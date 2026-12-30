#!/usr/bin/env node
/** Open the site a lesson was recorded on and report each step whose control changed or went missing. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { createJiti } from "jiti";

const usage = `Usage: npm run check:capture -- lesson.tourkit --base-url https://staging.example.org [options]

  --act                    Do each recorded action, to reach dialogs and later pages.
                           This changes data on the site. Use a test site.
  --storage-state file     Playwright storage state, for a site that needs a sign-in
  --pages file             JSON of recorded page ID or path to the address to open.
                           Recordings leave out query strings, so list pages that need one.
  --output folder          Save report.json, report.md and a screenshot of each problem
  --strict                 Also exit 1 for steps that only changed
  --timeout ms             How long to wait for a control (default 5000)
  --help                   Show this help

Without --act the site is only opened and read. Exit codes: 0 = every checked step
is there, 1 = a step is missing, 2 = the check could not run.
`;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORDS = { found: "Found", changed: "Changed", missing: "Missing", "not-checked": "Not checked" };
const RANK = { found: 0, changed: 1, missing: 2 };

async function targetChecker() {
  const { outputFiles } = await build({ entryPoints: [path.join(root, "browser-capture/target-check.ts")], bundle: true, write: false, format: "iife", globalName: "tourkitTargetCheck", target: "es2022", logLevel: "silent" });
  return outputFiles[0].text;
}

/** The best match in any frame, with a handle to act on. */
async function look(page, target, script, typed) {
  let best = { status: "missing", detail: "The page has no matching control." };
  for (const frame of page.frames()) {
    try {
      const found = await frame.evaluateHandle(({ script, target, typed }) => (0, eval)(`${script};tourkitTargetCheck`).checkTarget(target, document, typed), { script, target, typed });
      const { status, detail, label } = await found.evaluate(({ status, detail, label }) => ({ status, detail, label }));
      if (RANK[status] < RANK[best.status] || frame === page.mainFrame()) best = { status, detail, label, element: (await found.getProperty("element")).asElement() };
    } catch { /* The frame navigated away. The next look sees its new page. */ }
    if (best.status === "found") break;
  }
  return best;
}

async function waitFor(page, target, script, typed, timeout) {
  const until = Date.now() + timeout;
  let result = await look(page, target, script, typed);
  while (result.status === "missing" && Date.now() < until) {
    await page.waitForTimeout(150);
    result = await look(page, target, script, typed);
  }
  return result;
}

/** An answer the lesson accepts, or an obviously made-up one. */
async function sampleValue(step, steps, element) {
  const condition = step.variable && steps.map((item) => item.condition).find((item) => item?.variable === step.variable && item.expected !== undefined && item.operator !== "minLength");
  if (condition) return condition.expected;
  if (step.value !== undefined) return step.value;
  const type = await element.getAttribute("type");
  return { email: "tourkit-check@example.invalid", number: "1", date: "2026-01-01", time: "09:00", url: "https://example.invalid", tel: "5550100" }[type] ?? "Tourkit check";
}

async function perform(step, steps, element, typed, timeout) {
  if (["continue", "scroll"].includes(step.action) || !element) return;
  if (step.action === "key") return element.press(step.key, { timeout });
  if (step.action === "input" || step.action === "change") {
    const kind = await element.evaluate((node) => node.tagName === "SELECT" ? "select" : ["checkbox", "radio"].includes(node.type) ? "check" : "text");
    if (kind === "check") await element.check({ timeout });
    else if (kind === "select") {
      const labels = await element.evaluate((node) => [...node.options].map((option) => option.text));
      const value = await sampleValue(step, steps, element);
      await element.selectOption(labels.includes(value) ? { label: value } : { index: Math.max(0, labels.length - 1) }, { timeout });
    } else {
      const value = await sampleValue(step, steps, element);
      await element.fill(value, { timeout });
      typed.push(value);
    }
    return;
  }
  await element.click({ timeout });
}

export async function checkCapture(capture, { baseUrl, act = false, storageState, pages = {}, output, timeout = 5_000, executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } = {}) {
  const base = new URL(baseUrl);
  if (!["http:", "https:"].includes(base.protocol)) throw new Error("--base-url must be an http or https address.");
  const jiti = createJiti(import.meta.url, { fsCache: false });
  const { stepRoutes } = await jiti.import("../browser-capture/path-map.ts");
  const { entryStep } = await jiti.import("../browser-capture/practice.ts");
  const { steps } = capture;
  const recordedPage = (step) => capture.pages?.find((page) => page.id === (step.sourceDocumentId ?? step.target?.documentId)) ?? (capture.pages?.length === 1 ? capture.pages[0] : undefined);
  const address = (page) => new URL(pages[page.id] ?? pages[page.path] ?? page.path, base);
  const results = steps.map((step, index) => ({ step, id: step.id, number: index + 1, title: step.title }));
  const report = (result, status, detail, label) => Object.assign(result, { status, ...(detail ? { detail } : {}), ...(label && status === "changed" ? { label } : {}) });

  // Acting has to follow the lesson's own path. Reading can look at every step.
  let order = results;
  if (act) {
    order = [];
    for (let at = entryStep(capture); at >= 0 && !order.includes(results[at]);) {
      order.push(results[at]);
      const { to } = stepRoutes(steps, at)[0];
      at = to ? steps.findIndex((step) => step.id === to && !step.disabled) : -1;
    }
  }
  const script = await targetChecker();
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}) });
  try {
    const context = await browser.newContext({ viewport: { width: capture.viewport.width, height: capture.viewport.height }, ...(storageState ? { storageState } : {}) });
    const page = await context.newPage();
    page.setDefaultTimeout(Math.max(timeout, 10_000));
    if (output) await mkdir(output, { recursive: true });
    const typed = [];
    let opened;
    let problem;
    let blocked = false;
    let acted = false;
    for (const result of order) {
      const { step } = result;
      if (step.disabled) { report(result, "not-checked", "Hidden from the tutorial."); continue; }
      if (step.scene) { report(result, "not-checked", "Written in Studio, so it has no page to check."); continue; }
      const recorded = recordedPage(step);
      if (!recorded) { report(result, "not-checked", "The recording does not name this step’s page."); continue; }
      const wanted = address(recorded);
      let moved;
      if (opened !== recorded.id) {
        if (act && opened) {
          await page.waitForURL((url) => url.pathname === wanted.pathname, { timeout, waitUntil: "domcontentloaded" }).catch(() => {});
          if (new URL(page.url()).pathname !== wanted.pathname && !blocked) moved = `The step before it led to ${new URL(page.url()).pathname}, not ${wanted.pathname}.`;
        }
        if (!act || !opened || moved || blocked) {
          problem = undefined;
          try {
            const response = await page.goto(wanted.href, { waitUntil: "load" });
            const landed = new URL(page.url());
            if (response && response.status() >= 400) problem = `${wanted.pathname} answered with error ${response.status()}.`;
            else if (landed.pathname !== wanted.pathname) problem = `${wanted.pathname} opened ${landed.pathname} instead.${storageState ? "" : " If it asks for a sign-in, use --storage-state."}`;
          } catch (error) { problem = `${wanted.pathname} did not open: ${error.message.split("\n")[0]}`; }
        }
        opened = recorded.id;
        blocked = false;
        acted = false;
      }
      const shot = async () => {
        if (!output) return;
        result.screenshot = `step-${result.number}.png`;
        await page.screenshot({ path: path.join(output, result.screenshot) });
      };
      if (problem) { report(result, "missing", problem); if (result === order.find((item) => item.detail === problem)) await shot(); continue; }
      if (!step.target) { report(result, moved ? "changed" : "found", moved ?? "It has no control, so only its page was checked."); continue; }
      const { status, detail, label, element } = await waitFor(page, step.target, script, typed, act || !acted ? timeout : 500);
      if (status === "missing" && blocked) report(result, "not-checked", "An earlier step on this page could not be done.");
      else if (status === "missing" && acted && !act) report(result, "not-checked", "Not on the page as it first opens. Use --act to do the steps before it.");
      else {
        report(result, moved && status === "found" ? "changed" : status, [moved, detail].filter(Boolean).join(" "), label);
        if (result.status !== "found") await shot();
      }
      if (step.action !== "continue" && step.action !== "scroll") acted = true;
      if (!act || !element) { blocked ||= act && status === "missing"; continue; }
      try { await perform(step, steps, element, typed, timeout); }
      catch (error) {
        report(result, "missing", `Its control is there but could not be used: ${error.message.split("\n")[0]}`);
        await shot();
        blocked = true;
      }
    }
  } finally { await browser.close(); }
  for (const result of results) if (!result.status) report(result, "not-checked", result.step.disabled ? "Hidden from the tutorial." : "On another path. --act follows the successful one.");
  const checked = results.map(({ step: _step, ...result }) => result);
  const summary = Object.fromEntries(Object.keys(WORDS).map((status) => [status, checked.filter((result) => result.status === status).length]));
  return { format: "tourkit-capture-check", version: 1, lesson: { id: capture.id, title: capture.title }, site: base.origin, checkedAt: new Date().toISOString(), acted: act, summary, steps: checked };
}

export function captureCheckMarkdown({ lesson, site, checkedAt, summary, steps }) {
  const cell = (text) => String(text ?? "").replace(/\s+/g, " ").replaceAll("|", "\\|");
  return [`# ${lesson.title}`, "", `Checked against ${site} on ${checkedAt.slice(0, 10)}: ${Object.entries(WORDS).map(([status, word]) => `${summary[status]} ${word.toLowerCase()}`).join(", ")}.`, "",
    "| Step | Result | Detail |", "| --- | --- | --- |", ...steps.map((step) => `| ${step.number}. ${cell(step.title)} | ${WORDS[step.status]} | ${cell(step.detail)} |`), ""].join("\n");
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    "base-url": { type: "string" }, act: { type: "boolean", default: false }, "storage-state": { type: "string" }, pages: { type: "string" },
    output: { type: "string" }, strict: { type: "boolean", default: false }, timeout: { type: "string", default: "5000" }, help: { type: "boolean", default: false },
  } });
  if (values.help) { process.stdout.write(usage); return; }
  if (positionals.length !== 1 || !values["base-url"]) throw new Error(usage);
  const timeout = Number(values.timeout);
  if (!Number.isInteger(timeout) || timeout < 100 || timeout > 120_000) throw new Error("--timeout must be from 100 to 120000.");
  const { importBrowserCapture } = await createJiti(import.meta.url, { fsCache: false }).import("../browser-capture/archive.ts");
  const capture = await importBrowserCapture(new Uint8Array(await readFile(path.resolve(positionals[0]))));
  const output = values.output && path.resolve(values.output);
  const report = await checkCapture(capture, { baseUrl: values["base-url"], act: values.act, timeout, output,
    ...(values["storage-state"] ? { storageState: path.resolve(values["storage-state"]) } : {}),
    ...(values.pages ? { pages: JSON.parse(await readFile(path.resolve(values.pages), "utf8")) } : {}) });
  const markdown = captureCheckMarkdown(report);
  if (output) {
    await writeFile(path.join(output, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    await writeFile(path.join(output, "report.md"), markdown);
  }
  process.stdout.write(markdown);
  if (report.summary.missing || (values.strict && report.summary.changed)) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 2; });
}
