/** Exercise only a trusted, synthetic local archive with the network disabled.
 * Inspect a small single-field form, learn from observable results, then compare
 * the exported player in another browser context against held-out inputs. */
import { createJiti } from "jiti";
import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { openLocalDemo } from "./demo-replay.mjs";
import { buildCapturePlayerRuntime } from "./build-capture-studio.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const jiti = createJiti(import.meta.url);
const { parseBrowserCapture, exportBrowserCaptureZip, analyzeCapture, reviewWithModel, applyProposals } =
  await jiti.import("../browser-capture/index.ts");
const { browserCaptureInteractiveHtml } = await jiti.import("../browser-capture-export/index.ts");

const field = "input:not([type]),input[type=text],input[type=number],textarea";
const submit = "button[type=submit],form button:not([type]),input[type=submit]";
const output = "output,[data-tourkit-result]";
const settle = async (page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

async function recorderScript() {
  const result = await build({
    stdin: {
      resolveDir: root,
      contents: `
    import {record} from "@rrweb/record";
    import {privatizeEvent} from "./apps/recorder-extension/privacy";
    let latest;
    const stop=record({
      emit(e){if(e.type===2) latest=privatizeEvent(e,location.href);},
      maskAllInputs:true,maskInputFn:()=>"",maskTextSelector:"[data-tourkit-mask],.rr-mask,[contenteditable]",
      blockSelector:"[data-tourkit-private],[data-private],.rr-block",inlineStylesheet:true,
      slimDOMOptions:{script:true,comment:true},recordCanvas:false
    });
    window.snapshotPractice=(query)=>{
      record.takeFullSnapshot(true);
      const target=Array.from(document.querySelectorAll(query)).find(e=>e.getClientRects().length && getComputedStyle(e).visibility!=="hidden");
      if (!target || !latest) throw Error("A required control is missing.");
      return {event:latest,id:record.mirror.getId(target),label:(target.getAttribute("aria-label")||target.labels?.[0]?.textContent||target.textContent||target.tagName).trim().slice(0,100)};
    };
  `,
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
  });
  return result.outputFiles[0].text;
}

async function discover(demo) {
  const { page, reset } = demo;
  // A bounded one-hop search. A source author can explicitly mark auxiliary
  // buttons safe to explore. Never follow arbitrary URLs or file controls.
  const buttons = page.locator("button[data-tourkit-explore]");
  const outcomes = [];
  for (let i = 0, count = Math.min(8, await buttons.count()); i < count; i++) {
    await reset();
    const action = buttons.nth(i);
    if (!(await action.isVisible()) || !(await action.isEnabled())) continue;
    const before = await page.locator("body").innerText();
    await action.click();
    await settle(page);
    const changed = before !== (await page.locator("body").innerText());
    outcomes.push({ button: i + 1, changed, hasForm: (await page.locator(field).filter({ visible: true }).count()) === 1 });
  }
  const index = outcomes.find((o) => o.hasForm)?.button;
  const start = async () => {
    await reset();
    if (index) await buttons.nth(index - 1).click();
    await settle(page);
  };
  await start();
  for (const selector of [field, submit, output])
    if ((await page.locator(selector).filter({ visible: true }).count()) !== 1)
      throw new Error("Select a demo with one visible text or numeric field, submit button and output.");
  return { start, outcomes };
}

async function observeForm(demo, start, value, save) {
  await start();
  const page = demo.page;
  const input = page.locator(field).filter({ visible: true });
  const button = page.locator(submit).filter({ visible: true });
  const result = page.locator(output).filter({ visible: true });
  if (save) await page.addScriptTag({ content: await recorderScript() });
  const snap = (selector) => page.evaluate((query) => window.snapshotPractice(query), selector);
  const before = await result.innerText();
  const entry = save && (await snap(field));
  await input.fill(value);
  const action = save && (await snap(submit));
  const missing = demo.missing.length;
  await button.click();
  await page
    .waitForFunction(
      ({ selector, before }) =>
        Array.from(document.querySelectorAll(selector)).some((e) => e.getClientRects().length && e.innerText !== before),
      { selector: output, before },
      { timeout: 2000 },
    )
    .catch(() => {});
  await settle(page);
  const outcome = await result.innerText();
  if (outcome === before || demo.missing.length !== missing || outcome.length > 500)
    throw new Error("The demo produced no distinct, bounded result or required an unavailable service.");
  const pixels = value ? await result.screenshot({ animations: "disabled", timeout: 1500 }).catch(() => null) : null;
  return { value, outcome, pixels, ...(save ? { entry, action, final: await snap(output) } : {}) };
}

function captureFrom(example, viewport) {
  const now = new Date().toISOString();
  const snapshots = [example.entry, example.action, example.final];
  const steps = snapshots.map(({ id, label }, i) => ({
    id: ["enter", "save", "result"][i],
    action: ["input", "click", "continue"][i],
    atMs: i * 1000,
    snapshotIndex: i + 1,
    title: ["Try a value", "Submit the form", "Check the result"][i],
    instruction: [
      "Enter a practice value and press Enter.",
      "Select the submit button.",
      "Review the result, then finish or reset.",
    ][i],
    ...(i === 2 ? {} : { target: { nodeId: id, label } }),
  }));
  return parseBrowserCapture({
    format: "tourkit-browser-capture",
    version: 1,
    id: "explored-" + crypto.randomUUID(),
    title: "Practice a form submission",
    createdAt: now,
    updatedAt: now,
    engine: { name: "rrweb", version: "2.2.2" },
    viewport,
    privacy: { mode: "unreviewed" },
    manifest: { mode: "interface", requires: ["rrweb", "sandboxed-dom"] },
    events: [
      { type: 4, timestamp: 1000, data: { ...viewport, href: "https://demo.invalid/" } },
      ...snapshots.map(({ event }, i) => ({ ...JSON.parse(JSON.stringify(event)), timestamp: 1000 + i * 1000 })),
    ],
    steps,
    warnings: [],
  });
}

function infer(observed, numeric) {
  const [blank, a, b] = observed;
  const changes = [{ kind: "name", step: 1, variable: "answer" }];
  if (blank.outcome !== a.outcome && blank.outcome !== b.outcome)
    changes.push({ kind: "check", step: 2, variable: "answer", operator: "required", otherwise: 1, message: blank.outcome });
  const node = a.final.id;
  const template = a.outcome.replace(a.value, "{{answer}}");
  if (template !== a.outcome && template === b.outcome.replace(b.value, "{{answer}}"))
    changes.push({ kind: "bind", step: 3, node, template });
  else if (numeric) {
    const parts = [a, b].map((item) => item.outcome.match(/^([^\d-]*)(-?\d+(?:\.\d{1,6})?)([^\d]*)$/));
    const [left, right] = parts;
    if (left && right && left[1] === right[1] && left[3] === right[3]) {
      const slope = (Number(right[2]) - Number(left[2])) / (Number(b.value) - Number(a.value));
      const constant = Number(left[2]) - slope * Number(a.value);
      const decimals = left[2].split(".")[1]?.length ?? 0;
      changes.push(
        {
          kind: "adapter",
          step: 2,
          rule: { kind: "calculate", left: "answer", operator: "multiply", right: slope, variable: "subtotal", decimals: 6 },
        },
        {
          kind: "adapter",
          step: 2,
          rule: { kind: "calculate", left: "subtotal", operator: "add", right: constant, variable: "total", decimals },
        },
        { kind: "bind", step: 3, node, template: left[1] + "{{total}}" + left[3] },
      );
    }
  }
  return changes;
}

// Measure the result region independently from text correctness. No screenshot
// bytes are written to the report or included in the model inventory.
async function visualComparison(page, reference, actual) {
  if (!reference || !actual) return { status: "Unavailable" };
  if (reference.equals(actual)) return { status: "Exact pixels", meanError: 0 };
  return page.evaluate(
    async (urls) => {
      const [a, b] = await Promise.all(
        urls.map(async (src) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(image, 0, 0);
          return {
            width: canvas.width,
            height: canvas.height,
            data: ctx.getImageData(0, 0, canvas.width, canvas.height).data,
          };
        }),
      );
      if (a.width !== b.width || a.height !== b.height)
        return { status: "Size changed", reference: [a.width, a.height], actual: [b.width, b.height] };
      let error = 0;
      for (let i = 0; i < a.data.length; i++) error += Math.abs(a.data[i] - b.data[i]);
      return {
        status: error ? "Pixels differ" : "Exact pixels",
        meanError: Number((error / a.data.length / 255).toFixed(6)),
      };
    },
    [reference, actual].map((data) => "data:image/png;base64," + data.toString("base64")),
  );
}

async function compare(browser, capture, runtime, observed) {
  const context = await browser.newContext({
    offline: true,
    serviceWorkers: "block",
    viewport: { width: capture.viewport.width + 400, height: capture.viewport.height + 500 },
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const requests = [];
    page.on("request", (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    const frame = page.frameLocator('iframe[title$=" — captured interface"]').frameLocator(".replayer-wrapper > iframe");
    await page.setContent(browserCaptureInteractiveHtml(capture, runtime));
    const rows = [];
    for (const probe of observed) {
      await page.getByRole("button", { name: "Reset", exact: true }).click();
      const input = frame.locator(field).filter({ visible: true });
      await input.fill(probe.value);
      await input.press("Enter");
      await frame.locator(submit).filter({ visible: true }).click();
      await page.waitForFunction(() => /\b[13] of /.test(document.querySelector("[data-testid=tutorial-card-heading]")?.textContent ?? ""));
      const warning = await page
        .locator(".tk-capture-player-notice")
        .evaluateAll((items) => items[0]?.firstChild?.textContent?.trim());
      const actual =
        warning ??
        (await frame
          .locator(output)
          .filter({ visible: true })
          .evaluateAll((items) => (items.length === 1 ? items[0].innerText : null)));
      const pixels =
        probe.pixels && !warning && actual
          ? await frame
              .locator(output)
              .filter({ visible: true })
              .screenshot({ animations: "disabled", timeout: 1500 })
              .catch(() => null)
          : null;
      const visual = await visualComparison(page, probe.pixels, pixels);
      rows.push({ value: probe.value, reference: probe.outcome, actual, match: actual === probe.outcome, visual });
    }
    if (requests.length) throw new Error("Unexpected request in the reconstructed lesson.");
    return rows;
  } finally {
    await context.close();
  }
}

export async function reconstructDemo(browser, archive, settings, shareExamples = false) {
  const demo = await openLocalDemo(browser, archive);
  const report = {
    status: "Unresolved",
    scope: "Displayed output for the listed cases in this offline demo only",
    rounds: [],
  };
  try {
    // Use the same scale as the standalone player for pixel comparisons.
    await demo.page.setViewportSize({ width: 1120, height: 720 });
    demo.page.setDefaultTimeout(5000);
    const { start, outcomes } = await discover(demo);
    report.explored = outcomes;
    const numeric = (await demo.page.locator(field).filter({ visible: true }).getAttribute("type")) === "number";
    const inputs = numeric ? ["", "2", "4", "9", "1.5"] : ["", "Maple", "Olive", "Sol", "Night market"];
    const probes = [];
    for (const [index, value] of inputs.entries()) probes.push(await observeForm(demo, start, value, index === 1));
    if (demo.missing.length) throw new Error("The demo needs resources that are absent from the archive.");
    const baseline = captureFrom(probes[1], demo.page.viewportSize());
    const runtime = await buildCapturePlayerRuntime();
    let capture = baseline;
    if (settings) {
      const analysis = analyzeCapture(baseline);
      const review = await reviewWithModel(baseline, analysis, settings);
      capture = applyProposals(
        baseline,
        review.suggestions.map((s) => s.change),
        analysis.screens,
      );
      report.modelAttempts = review.attempts;
    }
    const candidates = infer(probes.slice(0, 3), numeric);
    const assisted = Boolean(settings && shareExamples);
    let strategy = settings ? "Model review" : "Recorded checkpoints";
    for (let i = 0; i < (assisted ? 3 : 2); i++) {
      const rows = await compare(browser, capture, runtime, probes);
      report.rounds.push({ strategy, rows });
      if (rows.every((row) => row.match) && new Set(rows.map((r) => r.actual)).size >= 3) {
        report.status = "Verified";
        report.heldOut = inputs.slice(3);
        report.visualScope =
          "Result element only, reported separately from correctness. Blank inputs use the player warning.";
        report.exactVisualMatches = rows.filter((r) => r.visual.status === "Exact pixels").length;
        return { report, capture, html: browserCaptureInteractiveHtml(capture, runtime) };
      }
      if (i === 0 && assisted) {
        const analysis = analyzeCapture(baseline);
        analysis.suggestions = candidates.map((change) => ({ change, reason: "From synthetic input and output examples." }));
        const review = await reviewWithModel(baseline, analysis, { ...settings, examples: rows.slice(0, 3) });
        const changes = review.suggestions.map((s) => s.change);
        report.repairAttempts = review.attempts;
        strategy = "Model repair with three examples";
        capture = applyProposals(baseline, changes, analysis.screens);
      } else if (i === Number(assisted)) {
        const fallback = applyProposals(baseline, candidates);
        if (JSON.stringify(fallback.steps) === JSON.stringify(capture.steps)) break;
        strategy = "Observed input and output rules";
        capture = fallback;
      }
    }
    report.reason = "The implemented rules did not reproduce all reference outputs. No lesson was published.";
  } catch (error) {
    report.reason = error.message.slice(0, 300);
  } finally {
    await demo.context.close();
  }
  return { report };
}

export async function writeReconstruction(result, directory) {
  // A fresh destination keeps a failed verification from leaving stale exports.
  await mkdir(directory);
  await writeFile(path.join(directory, "evidence.json"), JSON.stringify(result.report, null, 2));
  if (result.report.status !== "Verified") return;
  await writeFile(path.join(directory, "practice.html"), result.html);
  await writeFile(
    path.join(directory, "practice.tourkit"),
    new Uint8Array(await (await exportBrowserCaptureZip(result.capture)).arrayBuffer()),
  );
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [trust, file, out, option] = process.argv.slice(2);
  if (trust !== "--trust-local-demo" || !file || !out || (option && !["--model", "--model-examples"].includes(option)))
    throw new Error("Usage: npm run reconstruct -- --trust-local-demo archive.json new-folder [--model | --model-examples]");
  const settings = option
    ? {
        provider: "compatible",
        endpoint: process.env.TOURKIT_MODEL_URL,
        model: process.env.TOURKIT_MODEL_NAME,
        key: process.env.TOURKIT_MODEL_KEY,
      }
    : undefined;
  const browser = await chromium.launch({
    channel: "chromium",
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  try {
    const result = await reconstructDemo(
      browser,
      JSON.parse(await readFile(file, "utf8")),
      settings,
      option === "--model-examples",
    );
    await writeReconstruction(result, out);
    console.log(result.report.status, result.report.reason ?? result.report.scope);
    if (result.report.status !== "Verified") process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
