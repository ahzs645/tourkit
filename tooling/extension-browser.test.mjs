import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { createJiti } from "jiti";
import { buildTutorialExample } from "./build-example.mjs";

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHANNEL = "tourkit-recorder-v1";
const privateImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test("MV3 recorder captures, recovers and opens an editable portable website in Studio", { timeout: 150_000 }, async (t) => {
  const output = path.join(kit, ".tmp-tourkit-extension-test");
  await buildTutorialExample("simulated-backend", path.join(output, "source"));
  const extension = path.join(output, "extension");
  await rm(extension, { recursive: true, force: true });
  await cp(path.join(kit, "dist-extension"), extension, { recursive: true });
  const manifestPath = path.join(extension, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  assert.deepEqual(manifest.permissions.sort(), ["activeTab", "downloads", "scripting", "storage"]);
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.commands["capture-checkpoint"].suggested_key.default, "Alt+Shift+Y");
  // Chrome's native screenshot API requires activeTab activation or all_urls.
  // Playwright cannot activate the toolbar grant, so this disposable profile's
  // test-only manifest uses all_urls and visits only the local fixture. Assert
  // above that this grant is never present in the distributed manifest.
  assert.equal(manifest.host_permissions, undefined);
  manifest.host_permissions = ["<all_urls>"];
  await writeFile(manifestPath, JSON.stringify(manifest));
  const sourceRoot = path.join(output, "source");
  const requests = [];
  const server = createServer(async (request, response) => {
    requests.push(request.url);
    if (request.url === "/logo.svg") {
      response.writeHead(200, { "Content-Type": "image/svg+xml" }).end('<svg xmlns="http://www.w3.org/2000/svg" width="15" height="12"><rect width="15" height="12" fill="blue"/></svg>');
      return;
    }
    const name = decodeURIComponent(new URL(request.url, "http://localhost").pathname).replace(/^\/+/, "") || "index.html";
    const file = path.resolve(sourceRoot, name);
    if (!file.startsWith(`${sourceRoot}${path.sep}`)) { response.writeHead(403).end(); return; }
    try {
      const bytes = await readFile(file);
      response.writeHead(200, { "Content-Type": file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html" }).end(bytes);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = await mkdtemp(path.join(tmpdir(), "tourkit-recorder-test-"));
  let context;
  t.after(async () => { await context?.close(); server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); await rm(profile, { recursive: true, force: true }); });
  const executablePath = process.env.TOURKIT_TEST_EXTENSION_CHROMIUM ?? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  context = await chromium.launchPersistentContext(profile, {
    headless: true, channel: "chromium", ...(executablePath ? { executablePath } : {}),
    viewport: { width: 1280, height: 900 }, acceptDownloads: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--no-sandbox", "--disable-dev-shm-usage", `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const extensionOrigin = new URL(worker.url()).origin === "null" ? worker.url().split("/").slice(0, 3).join("/") : new URL(worker.url()).origin;
  const dashboard = await context.newPage();
  await dashboard.goto(`${extensionOrigin}/dashboard.html`);
  await dashboard.getByRole("heading", { name: "Your recordings" }).waitFor();
  const command = (message) => dashboard.evaluate(async ({ channel, message }) => {
    const result = await chrome.runtime.sendMessage({ channel, ...message });
    if (!result?.ok) throw new Error(result?.error || "Recorder command failed");
    return result;
  }, { channel: CHANNEL, message });
  const status = async () => (await command({ type: "status" })).active;
  const popup = await context.newPage();
  await popup.goto(`${extensionOrigin}/popup.html`);
  await popup.getByText("Privacy options", { exact: true }).click();
  await expect(popup.getByLabel("Show form values and editable text", { exact: true })).not.toBeChecked();
  await popup.close();
  const source = await context.newPage();
  await source.goto(`${origin}/?token=never-export-this-token#private-fragment`);
  await source.getByRole("button", { name: "New project", exact: true }).waitFor();
  const sourceAppearance = await source.locator(".simulation-demo").evaluate((element) => ({
    background: getComputedStyle(element).backgroundColor,
    font: getComputedStyle(element).fontFamily,
  }));
  await source.evaluate((privateImage) => {
    const privateBlock = document.createElement("div");
    privateBlock.dataset.tourkitPrivate = "";
    privateBlock.textContent = "never-export-private-region";
    Object.assign(privateBlock.style, { position: "fixed", left: "12px", top: "90px", width: "220px", height: "35px", background: "red", zIndex: "50" });
    const secret = document.createElement("input"); secret.type = "password"; secret.value = "never-export-password";
    Object.assign(secret.style, { position: "fixed", left: "12px", top: "130px", width: "220px", height: "35px", zIndex: "50" });
    const sample = document.createElement("input"); sample.value = "Visible tutorial example";
    Object.assign(sample.style, { position: "fixed", left: "12px", top: "250px", width: "220px", height: "35px", zIndex: "50", background: "#167044" });
    const image = document.createElement("img"); image.src = privateImage; image.alt = "never-export-private-image";
    privateBlock.append(image);
    const logo = new Image();
    logo.src = "/logo.svg";
    logo.alt = "Demo logo";
    document.body.append(privateBlock, secret, sample, logo);
    const stylesheet = document.createElement("style");
    // A large captured stylesheet used to be repeated in every step snapshot.
    stylesheet.textContent = `.tourkit-large-page { --payload: "${"x".repeat(2_600_000)}"; }`;
    document.head.append(stylesheet);
    document.body.insertAdjacentHTML("beforeend", `
      <svg id="public-capture-icon" width="30" height="30" style="position:fixed;left:12px;top:210px">
        <circle cx="15" cy="15" r="10" fill="blue" />
      </svg>
      <svg data-tourkit-private width="220" height="35" style="position:fixed;left:12px;top:170px;z-index:50">
        <text x="5" y="20">never-export-private-svg</text>
        <rect width="220" height="35" fill="red" />
      </svg>`);
    return logo.decode();
  }, privateImage);
  const tabId = await dashboard.evaluate(async (origin) => (await chrome.tabs.query({ url: `${origin}/*` }))[0].id, origin);
  const started = await command({ type: "start", tabId, title: "Recorded project workflow", screenshots: true, privateSelector: "" });
  assert.ok(started.sessionId);
  await expect.poll(async () => (await status()).eventCount).toBeGreaterThan(0);
  try { await expect.poll(async () => (await status()).screenshotBytes, { timeout: 15_000 }).toBeGreaterThan(0); }
  catch (error) {
    console.error("Screenshot capture notes:", (await status()).warnings);
    console.error("Native screenshot API:", await dashboard.evaluate(async () => { try { await chrome.tabs.captureVisibleTab(); return "available"; } catch (error) { return String(error); } }));
    throw error;
  }
  const initial = await status();
  const firstScreenshot = initial.steps.find((step) => step.screenshot)?.screenshot;
  assert.ok(firstScreenshot, "The real extension should capture a redacted native screenshot.");
  const pixels = await source.evaluate(async (dataUrl) => {
    const image = new Image(); image.src = dataUrl; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const drawing = canvas.getContext("2d"); drawing.drawImage(image, 0, 0);
    return [105, 145, 185, 275].map((y) => [...drawing.getImageData(185, y, 1, 1).data]);
  }, firstScreenshot.dataUrl);
  for (const pixel of pixels) assert.deepEqual(pixel, [23, 39, 56, 255], "Private HTML, passwords, SVG and ordinary form fields must be covered by default.");

  await source.getByRole("button", { name: "New project", exact: true }).click();
  await source.getByLabel("Project name", { exact: true }).pressSequentially("Autumn launch", { delay: 15 });
  await source.getByRole("button", { name: "Create project", exact: true }).click();
  await source.getByRole("button", { name: /Autumn launch.*Open project/ }).click();
  assert.equal(await source.getByLabel("Project name", { exact: true }).inputValue(), "Autumn launch");
  await source.getByLabel("Project name", { exact: true }).fill("Autumn launch revised");
  await source.getByRole("button", { name: "Save changes", exact: true }).click();
  await source.getByText("Saved Autumn launch revised.", { exact: true }).waitFor();
  assert.equal(requests.filter((url) => url.startsWith("/api/")).length, 0, "The simulated backend should never reach the HTTP server.");
  await source.evaluate(() => {
    const menu = document.createElement("div");
    menu.id = "transient-checkpoint-menu";
    menu.textContent = "Temporary menu shown only at the checkpoint";
    document.body.prepend(menu);
  });
  await command({ type: "capture-checkpoint", tabId });
  await expect.poll(async () => (await status()).steps.find((step) => step.title === "Captured checkpoint")?.screenshot?.width ?? 0).toBeGreaterThan(0);
  await source.locator("#transient-checkpoint-menu").evaluate((menu) => menu.remove());
  await command({ type: "pause", sessionId: started.sessionId });
  assert.equal((await status()).status, "paused");
  await command({ type: "resume", sessionId: started.sessionId, tabId });
  await source.reload();
  await source.locator("#tourkit-recorder-indicator").waitFor();
  await expect.poll(async () => (await status()).pages.length).toBe(2);
  await command({ type: "stop", sessionId: started.sessionId });
  const recorded = await status();
  assert.equal(recorded.status, "stopped");
  assert.ok(recorded.steps.some((step) => step.action === "input"));
  assert.ok(recorded.steps.some((step) => step.action === "click" && /New project/.test(step.title)));
  assert.ok(recorded.assetBytes > 0, "Stylesheets should be bundled as local assets.");

  // Terminating the worker proves the session is in IndexedDB, not a worker global.
  const cdp = await context.newCDPSession(dashboard);
  const { targetInfos } = await cdp.send("Target.getTargets");
  const serviceWorker = targetInfos.find((target) => target.type === "service_worker" && target.url === worker.url());
  if (serviceWorker) await cdp.send("Target.closeTarget", { targetId: serviceWorker.targetId });
  await dashboard.reload();
  await dashboard.getByRole("heading", { name: "Recorded project workflow", exact: true }).waitFor();
  assert.equal((await status()).eventCount, recorded.eventCount);
  const studioOpened = context.waitForEvent("page");
  await dashboard.getByRole("button", { name: "Open in Studio", exact: true }).click();
  const studio = await studioOpened;
  await studio.getByLabel("Tutorial title", { exact: true }).waitFor();
  assert.equal(await studio.getByLabel("Tutorial title", { exact: true }).inputValue(), "Recorded project workflow");
  const replayFrame = studio.frameLocator('iframe[title$=" — captured interface"]').frameLocator(".replayer-wrapper > iframe");
  await replayFrame.getByRole("button", { name: "New project", exact: true }).waitFor();
  await replayFrame.locator("#public-capture-icon circle").waitFor({ state: "attached" });
  assert.deepEqual(await replayFrame.locator(".simulation-demo").evaluate((element) => ({
    background: getComputedStyle(element).backgroundColor,
    font: getComputedStyle(element).fontFamily,
  })), sourceAppearance, "The captured interface must preserve its real stylesheet, not just its HTML text.");
  await studio.getByRole("button", { name: /Select Create project/ }).click();
  await replayFrame.getByRole("button", { name: "Create project", exact: true }).waitFor();
  await studio.getByRole("button", { name: /Select Save changes/ }).click();
  await replayFrame.getByRole("button", { name: "Save changes", exact: true }).waitFor();
  await studio.getByText("Replace recorded checkpoint", { exact: true }).click();
  const checkpointChoice = studio.getByLabel("Use the captured screen from", { exact: true });
  await checkpointChoice.selectOption({ label: (await checkpointChoice.getByRole("option", { name: /Captured checkpoint/ }).textContent()).trim() });
  await studio.getByRole("button", { name: "Replace checkpoint", exact: true }).click();
  await replayFrame.getByText("Temporary menu shown only at the checkpoint", { exact: true }).waitFor();
  await studio.getByRole("heading", { name: "Select Save changes", exact: true }).waitFor();
  await studio.getByRole("button", { name: "Restore points", exact: true }).click();
  await studio.getByRole("option", { name: /Before replacing a checkpoint/ }).waitFor({ state: "attached" });
  await studio.getByRole("button", { name: "Close dialog", exact: true }).click();
  await studio.getByLabel("Tutorial title", { exact: true }).fill("Edited extension recording");
  const download = studio.waitForEvent("download");
  await studio.getByRole("button", { name: "Save package", exact: true }).click();
  const saved = await download;
  const evidence = process.env.TOURKIT_EXTENSION_ARTIFACT_DIR ?? path.join(output, "evidence");
  await mkdir(evidence, { recursive: true });
  const capturePath = path.join(evidence, "recorded-and-edited.tourkit");
  await saved.saveAs(capturePath);
  const { importBrowserCapture } = await createJiti(import.meta.url).import(path.join(kit, "browser-capture/index.ts"));
  const capture = await importBrowserCapture(new Uint8Array(await readFile(capturePath)));
  const serialized = JSON.stringify(capture);
  assert.equal(capture.title, "Edited extension recording");
  assert.equal(capture.pages.length, 2);
  assert.equal(capture.events.filter((event) => event.type === 2).length, 3, "Only the initial, resumed and navigated segments need a full snapshot.");
  assert.ok(capture.assets.some(asset => asset.mime === "image/png"), "SVG artwork must travel as inert PNG data");
  assert.equal(await replayFrame.getByAltText("Demo logo").evaluate(img => img.naturalWidth), 30);
  for (const secret of ["never-export-private-region", "never-export-private-svg", "never-export-password", "Visible tutorial example", "never-export-this-token", "private-fragment"]) assert.ok(!serialized.includes(secret), `Capture must omit ${secret}`);
  assert.ok(!serialized.includes(privateImage), "An excluded private image must not remain hidden inside the asset bundle.");
  assert.ok(capture.steps.some((step) => step.screenshot));
  const guidedClick = capture.steps.find((step) => step.title === "Select New project");
  assert.equal(guidedClick?.screenshotGuide?.frameStepId, capture.steps[0].id, "The first click uses the preceding verified screenshot and its click position.");
  assert.ok(capture.steps.some((step) => step.afterMs >= step.atMs));
  assert.equal(capture.privacy.mode, "masked");
  assert.ok(!serialized.includes('"syntheticDataOnly":true'));
  await studio.getByRole("button", { name: "More export options" }).click();
  const interactive = studio.waitForEvent("download");
  await studio.getByRole("menuitem", { name: "Interactive HTML", exact: true }).click();
  const lessonPath = path.join(evidence, "project.html");
  await (await interactive).saveAs(lessonPath);
  // Exercise the actual extension's timestamps in a fresh, offline learner.
  // The hand-built sample starts just after each snapshot and misses exact ties.
  const viewer = await chromium.launch({ headless: true, channel: "chromium", ...(executablePath ? { executablePath } : {}) });
  t.after(() => viewer.close());
  const learner = await viewer.newPage({ offline: true });
  const remote = [];
  learner.on("request", req => { if (/^https?:/.test(req.url())) remote.push(req.url()); });
  await learner.goto(pathToFileURL(lessonPath).href);
  const screen = learner.frameLocator('iframe[title$=" — captured interface"]').frameLocator(".replayer-wrapper > iframe");
  const create = screen.getByRole("button", { name: "New project", exact: true });
  await expect(create).toBeVisible();
  await learner.getByRole("button", { name: "Next tutorial step", exact: true }).click();
  await expect(learner.locator(".tk-capture-target-ring")).toBeVisible();
  await create.click();
  const nameField = screen.getByLabel("Project name", { exact: true });
  await expect(nameField).toBeVisible();
  await expect(learner.locator(".tourkit-step-card h2")).toHaveText(capture.steps[2].title);
  await nameField.fill("A different name");
  await nameField.press("Enter");
  await expect(learner.locator(".tourkit-step-card h2")).toHaveText(capture.steps[3].title);
  await expect(nameField).toHaveValue("A different name");
  await screen.getByRole("button", { name: "Create project", exact: true }).click();
  await expect(screen.locator(".project-card")).toHaveCount(1);
  await learner.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(screen.locator(".project-card")).toHaveCount(0);
  await expect(screen.locator("#project-name")).toHaveCount(0);
  await expect(learner.getByTestId("tutorial-card-heading")).toContainText("1 of");
  assert.deepEqual(remote, []);
  await studio.screenshot({ path: path.join(evidence, "extension-studio.png"), fullPage: true });
  await dashboard.screenshot({ path: path.join(evidence, "recording-dashboard.png"), fullPage: true });

  // Showing form values is a choice for one recording. Protected inputs stay hidden.
  await source.bringToFront();
  await source.evaluate(() => {
    for (const [type, value, top] of [["text", "Shown tutorial example", "250px"], ["password", "still-hidden-password", "130px"]]) {
      const field = document.createElement("input"); field.type = type; field.value = value;
      Object.assign(field.style, { position: "fixed", left: "12px", top, width: "220px", height: "35px", zIndex: "50", background: "#167044" });
      document.body.append(field);
    }
  });
  const shown = await command({ type: "start", tabId, title: "Shown values", screenshots: true, privateSelector: "", maskFormValues: false });
  await expect.poll(async () => (await status()).screenshotBytes, { timeout: 15_000 }).toBeGreaterThan(0);
  const shownPixels = await source.evaluate(async (dataUrl) => {
    const image = new Image(); image.src = dataUrl; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const drawing = canvas.getContext("2d"); drawing.drawImage(image, 0, 0);
    return [145, 275].map((y) => [...drawing.getImageData(185, y, 1, 1).data]);
  }, (await status()).steps.find((step) => step.screenshot).screenshot.dataUrl);
  assert.deepEqual(shownPixels, [[23, 39, 56, 255], [22, 112, 68, 255]], "Only the password is covered when form values are shown.");
  await command({ type: "stop", sessionId: shown.sessionId });
  const shownEvents = await dashboard.evaluate((id) => new Promise((resolve, reject) => {
    const open = indexedDB.open("tourkit-browser-recorder-v1");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const read = open.result.transaction("chunks").objectStore("chunks").index("sessionId").getAll(id);
      read.onerror = () => reject(read.error);
      read.onsuccess = () => resolve(JSON.stringify(read.result));
    };
  }), shown.sessionId);
  assert.ok(shownEvents.includes("Shown tutorial example"));
  assert.ok(!shownEvents.includes("still-hidden-password"));
});
