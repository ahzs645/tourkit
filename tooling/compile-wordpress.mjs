import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { mkdir, mkdtemp, readFile, writeFile, copyFile, rm, rename, stat } from "node:fs/promises";
import path from "node:path";
import { once } from "node:events";
import { parseArgs, promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { createJiti } from "jiti";
import { buildWordPressLesson } from "./build-wordpress-lesson.mjs";
import { resolveWordPressVersion } from "./wordpress-version.mjs";

const kit = path.resolve(import.meta.dirname, "..");
const run = promisify(execFile);
const { values, positionals } = parseArgs({ allowPositionals: true, options: { wordpress: { type: "string" } } });
const [recipePath, zipPath, destination] = positionals;
if (positionals.length !== 3) throw new Error("Usage: compile-wordpress.mjs RECIPE.json PLUGIN.zip NEW_OUTPUT_DIRECTORY [--wordpress VERSION|latest]");
const recipe = JSON.parse(await readFile(recipePath, "utf8"));
if (!/^\d+\.\d+$/.test(recipe.php)
    || !recipe.plugin || !recipe.pluginVersion || !recipe.startPath?.startsWith("/") || recipe.startPath.startsWith("//")
    || !Array.isArray(recipe.steps) || !recipe.steps.length) throw new Error("Invalid WordPress recipe. See examples/wordpress.");
for (const [i, step] of recipe.steps.entries()) {
  if (!step.title || !step.instruction || Boolean(step.click) === Boolean(step.visible)
      || (i === recipe.steps.length - 1 && !step.visible))
    throw new Error(`Step ${i + 1} needs a title, instruction and one click or visible selector. End with a visible result.`);
}
const output = path.resolve(destination);
if (await stat(output).catch(e => { if (e.code !== "ENOENT") throw e; })) throw new Error("Choose a new output directory.");
const wordpressRequested = values.wordpress ?? recipe.wordpress;
const wordpress = await resolveWordPressVersion(wordpressRequested);
await mkdir(path.dirname(output), { recursive: true });
const staging = await mkdtemp(path.join(path.dirname(output), ".tmp-wordpress-output-"));
const temp = await mkdtemp(path.join(tmpdir(), "tourkit-wordpress-"));
const jiti = createJiti(import.meta.url);
const { exportBrowserCaptureZip } = await jiti.import(path.join(kit, "browser-capture/archive.ts"));
const { resourceKey } = await jiti.import(path.join(kit, "apps/recorder-extension/privacy.ts"));

async function startWordPress() {
  const core = path.join(temp, "core.zip");
  const archive = `https://wordpress.org/wordpress-${wordpress}.zip`;
  console.log(`Preparing WordPress ${wordpress} (requested ${wordpressRequested}) from ${archive}`);
  if (process.env.TOURKIT_WP_CORE_ZIP) await copyFile(process.env.TOURKIT_WP_CORE_ZIP, core);
  else await run("curl", ["--fail", "--location", "--silent", "--show-error", "--retry", "2", "--output", core, archive]);
  await run("unzip", ["-q", core, "-d", temp]);
  await copyFile(zipPath, path.join(temp, "plugin.zip"));
  const password = randomUUID();
  const buildId = randomUUID();
  const metadataFile = `tourkit-${buildId}.json`;
  const blueprint = { steps: [
    { step: "installPlugin", pluginData: { resource: "bundled", path: "plugin.zip" }, options: { activate: true } },
    ...(recipe.siteOptions ? [{ step: "setSiteOptions", options: recipe.siteOptions }] : []),
    { step: "runPHP", code: `<?php
      require '/wordpress/wp-load.php';
      require_once ABSPATH . 'wp-admin/includes/plugin.php';
      wp_set_password('${password}', get_user_by('login', 'admin')->ID);
      $plugins = array();
      foreach (get_plugins() as $file => $data) {
        if (is_plugin_active($file)) $plugins[$file] = $data['Version'];
      }
      file_put_contents(ABSPATH . '${metadataFile}', wp_json_encode(array(
        'wordpress' => get_bloginfo('version'), 'php' => PHP_VERSION, 'plugins' => $plugins
      )));
    ` },
  ] };
  const config = path.join(temp, "blueprint.json");
  await writeFile(config, JSON.stringify(blueprint));
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(process.env.TOURKIT_PLAYGROUND_CLI || "wp-playground-cli", [
    "server", "--port", String(port), "--php", recipe.php, "--workers=2",
    "--wordpress-install-mode=install-from-existing-files",
    "--mount-dir-before-install", path.join(temp, "wordpress"), "/wordpress",
    "--blueprint", config, "--blueprint-may-read-adjacent-files",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let problem;
  server.on("error", e => { problem = e.message; });
  server.on("exit", (code, signal) => { problem = `Playground exited (${code ?? signal}).`; });
  let log = "";
  for (const stream of [server.stdout, server.stderr]) stream.on("data", chunk => { log = (log + chunk).slice(-4000); });
  for (let n = 0; n < 360; n++) {
    if (problem) throw new Error(`${problem}\n${log}`);
    const response = await fetch(`${origin}/${metadataFile}`, { signal: AbortSignal.timeout(2000) }).catch(() => null);
    if (response?.ok && response.headers.get("content-type")?.includes("application/json")) {
      const actual = await response.json();
      if (actual.wordpress !== wordpress || actual.plugins[recipe.plugin] !== recipe.pluginVersion
          || !actual.php.startsWith(recipe.php + ".")) throw new Error(`Expected WordPress ${wordpress}, PHP ${recipe.php} and ${recipe.plugin} ${recipe.pluginVersion}. Installed: ${JSON.stringify(actual)}`);
      return { origin, password, actual };
    }
    await delay(500);
  }
  throw new Error(`Playground did not finish the blueprint.\n${log}`);
}

async function captureLesson({ origin, password }) {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  const viewport = { width: 1200, height: 740 };
  const page = await browser.newPage({ viewport });
  const responses = new Map();
  const portableMedia = /^(image\/(png|jpeg|webp|gif)|font\/(woff2?|ttf|otf)|application\/font-woff)$/;
  page.on("response", response => {
    const mime = response.headers()["content-type"]?.split(";")[0];
    if (response.ok() && portableMedia.test(mime ?? "")) responses.set(response.url(), { response, mime });
  });
  await page.route(/^https?:/, route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(origin + "/wp-login.php");
  await page.locator("#user_login").fill("admin");
  await page.locator("#user_pass").fill(password);
  await Promise.all([page.waitForURL("**/wp-admin/**"), page.locator("#wp-submit").click()]);
  await page.goto(origin + recipe.startPath);
  const bundle = await build({ absWorkingDir: kit, entryPoints: ["examples/wordpress/checkpoint.ts"], write: false,
    bundle: true, platform: "browser", format: "iife", globalName: "TourkitWordPress" });
  const script = bundle.outputFiles[0].text;
  const createdAt = new Date().toISOString();
  const capture = { format: "tourkit-browser-capture", version: 1, id: randomUUID(), title: recipe.title,
    createdAt, updatedAt: createdAt, engine: { name: "rrweb", version: JSON.parse(await readFile(path.join(kit, "node_modules/@rrweb/record/package.json"))).version },
    viewport, privacy: { mode: "masked" }, steps: [], pages: [], events: [], assets: [], warnings: [] };
  const resources = new Set();
  for (const [i, step] of recipe.steps.entries()) {
    console.log(`Recording ${i + 1}. ${step.title}`);
    const candidates = page.locator(step.click ?? step.visible);
    const locator = step.contains ? candidates.filter({ hasText: step.contains }) : candidates;
    await locator.waitFor({ state: "visible" });
    await locator.scrollIntoViewIfNeeded();
    await page.waitForLoadState("load");
    await page.evaluate(() => document.fonts.ready);
    await page.addScriptTag({ content: script });
    const state = await locator.evaluate((element, clickable) => window.TourkitWordPress.checkpoint(clickable ? element : undefined), Boolean(step.click));
    const id = `page-${i + 1}`;
    capture.pages.push({ id, origin, path: state.path });
    const start = i * 1000;
    capture.events.push({ type: 5, timestamp: start, data: { tag: "tourkit-document", payload: { documentId: id } } });
    for (const [j, event] of state.events.entries()) capture.events.push({ ...event, timestamp: start + j + 1 });
    const atMs = start + state.events.length + 1;
    capture.events.push({ type: 5, timestamp: atMs, data: { tag: "tourkit-checkpoint", payload: {} } });
    capture.steps.push({ id: `step-${i + 1}`, title: step.title, instruction: step.instruction,
      atMs, sourceDocumentId: id, action: step.click ? "click" : "continue",
      ...(step.click ? { target: { nodeId: state.nodeId, documentId: id, selector: step.click } } : {}) });
    state.resources.forEach(url => resources.add(url));
    if (step.click) await locator.click();
  }
  // rrweb inlines same-origin CSS. Keep referenced raster images and fonts as
  // embedded assets so the player can use them with its network disabled.
  for (const url of resources) {
    const asset = responses.get(url);
    if (!asset) continue;
    const { response, mime } = asset;
    const bytes = await response.body();
    if (bytes.length && bytes.length <= 2 * 1024 * 1024) capture.assets.push({
      id: `asset-${capture.assets.length + 1}`, url: resourceKey(url), mime, dataUrl: `data:${mime};base64,${bytes.toString("base64")}` });
  }
  // rrweb uses optional undefined fields in memory. Its portable wire format is JSON.
  return JSON.parse(JSON.stringify(capture));
}

let browser, server;
try {
  const environment = await startWordPress();
  const capture = await captureLesson(environment);
  await buildWordPressLesson(staging, capture);
  const archive = await exportBrowserCaptureZip(capture);
  await writeFile(path.join(staging, "lesson.tourkit"), new Uint8Array(await archive.arrayBuffer()));
  await copyFile(recipePath, path.join(staging, "recipe.json"));
  await writeFile(path.join(staging, "build.json"), JSON.stringify({
    ...environment.actual, wordpressRequested, pluginZipSha256: createHash("sha256").update(await readFile(zipPath)).digest("hex"),
    coreZipSha256: createHash("sha256").update(await readFile(path.join(temp, "core.zip"))).digest("hex"),
    builtAt: capture.createdAt, steps: capture.steps.length,
  }, null, 2) + "\n");
  await rename(staging, output);
  console.log(`Built ${output}/index.html and its editable Capture Studio project.`);
} finally {
  await browser?.close();
  if (server?.pid && server.exitCode === null && server.signalCode === null) {
    const ended = once(server, "exit");
    server.kill();
    await ended;
  }
  await rm(temp, { recursive: true, force: true });
  await rm(staging, { recursive: true, force: true });
}
