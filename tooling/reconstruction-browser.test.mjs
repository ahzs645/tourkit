import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createJiti } from "jiti";
import { buildCapturePlayerRuntime } from "./build-capture-studio.mjs";
import { reconstructDemo, writeReconstruction } from "./reconstruct-demo.mjs";

const jiti = createJiti(import.meta.url);
const { parseBrowserCapture, exportBrowserCaptureZip, importBrowserCapture, analyzeCapture, applyProposals } =
  await jiti.import("../browser-capture/index.ts");
const { browserCaptureInteractiveHtml } = await jiti.import("../browser-capture-export/index.ts");
const out = await mkdtemp(path.join(tmpdir(), "reconstruction-"));
const el = (id, tagName, attributes = {}, childNodes = []) => ({ type: 2, id, tagName, attributes, childNodes });
const text = (id, textContent) => ({ type: 3, id, textContent });
const zip = async (capture) => Buffer.from(await (await exportBrowserCaptureZip(capture)).arrayBuffer());
const url = (file) => pathToFileURL(path.resolve(file)).href;
const btn = (p, name) => p.getByRole("button", { name, exact: true });
const surface = (p) => p.frameLocator('iframe[title$=" — captured interface"]').frameLocator(".replayer-wrapper > iframe");
let browser, runtime, png, source;
before(async () => {
  browser = await chromium.launch({ channel: "chromium", executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  runtime = await buildCapturePlayerRuntime();
  const page = await browser.newPage({ offline: true, viewport: { width: 360, height: 116 } });
  await page.setContent(
    "<style>body{margin:0;background:#d5e9ed;color:#20576c;font:600 18px system-ui;padding:16px}i{display:inline-block;background:#218a92;margin:6px 5px 0 0;width:30px;border-radius:5px 5px 0 0}</style>April bookings<br>" +
      [31, 18, 40, 24, 50, 19, 33, 60, 48].map((h) => '<i style="height:' + h + 'px"></i>').join(""),
  );
  png = await page.screenshot();
  await page.close();
  source = fixture();
});
after(async () => {
  await browser?.close();
});
function fixture() {
  const css =
    "*{box-sizing:border-box}body{font:16px system-ui;background:#eff4f8;color:#173d57;padding:20px;margin:auto;max-width:840px}h1{margin:0 0 12px;font-size:26px}main{display:grid;grid-template-columns:1fr 1fr;gap:14px}section{background:white;border-radius:12px;padding:12px}section>div{margin:6px 0}iframe,canvas,img{width:360px;height:116px;border:0}strong{display:block;padding-bottom:5px}";
  const snap = (children) => ({
    type: 0,
    id: 1,
    childNodes: [el(2, "html", {}, [el(3, "head", {}, [el(4, "style", {}, [text(5, css)])]), el(6, "body", {}, children)])],
  });
  const entry = snap([
    el(7, "h1", {}, [text(8, "Booking report")]),
    el(9, "main", {}, [
      el(10, "section", {}, [
        el(11, "strong", {}, [text(12, "Report options")]),
        el(13, "div", { role: "switch", "aria-label": "Include notes" }),
        el(14, "div", { role: "combobox" }),
        el(15, "input", { type: "file" }),
        el(16, "a", { download: "report.txt" }, [text(17, "Download report")]),
        el(18, "div", { role: "status" }),
      ]),
      el(19, "section", {}, [
        el(20, "strong", {}, [text(21, "Bookings by day")]),
        el(22, "canvas", { width: 360, height: 116 }),
        el(23, "iframe", { src: "https://blocked.invalid/", title: "Partner dashboard" }),
        el(24, "img", { src: "https://missing.invalid/plot.png", alt: "Missing chart" }),
      ]),
    ]),
  ]);
  const rows = snap([
    el(25, "h1", {}, [text(26, "Saved reports")]),
    el(27, "div", { "aria-rowcount": "200" }),
    el(28, "p", {}, [text(29, "Ready")]),
  ]);
  const now = new Date().toISOString();
  return parseBrowserCapture({
    format: "tourkit-browser-capture",
    version: 1,
    id: "practice-lab",
    title: "Booking report practice",
    createdAt: now,
    updatedAt: now,
    engine: { name: "rrweb", version: "2.2.2" },
    viewport: { width: 960, height: 620 },
    privacy: { mode: "unreviewed" },
    events: [
      { type: 4, timestamp: 1000, data: { href: "https://demo.invalid/", width: 960, height: 620 } },
      ...[entry, rows].map((node, i) => ({
        type: 2,
        timestamp: 1001 + i * 1000,
        data: { node, initialOffset: { left: 0, top: 0 } },
      })),
    ],
    steps: [
      {
        id: "choose",
        action: "continue",
        atMs: 1,
        title: "Choose report options",
        instruction:
          "Choose a region and a sample file. Save a text report, then select Next to add a record. Chart shortcuts open the list directly.",
      },
      {
        id: "results",
        action: "continue",
        atMs: 1001,
        title: "Review saved reports",
        instruction: "Select More rows to check your report. Reset clears your choices, report and practice files.",
      },
    ],
    warnings: [],
  });
}

test("custom controls, sample transfers, timed updates, lists, visual regions and reset work offline", async (t) => {
  const analysis = analyzeCapture(source);
  for (const node of [22, 23, 24, 27])
    assert.ok(analysis.findings.some((f) => f.status === "Unresolved" && f.node === node));
  const changes = analysis.suggestions.map((s) => s.change);
  assert.deepEqual(
    changes.map((c) => c.rule.kind),
    ["toggle", "upload", "download"],
  );
  changes[2].rule.file.content = "Region {{region}} / {{sample15}} / {{toggle13}}";
  const add = (step, rule) => changes.push({ kind: "adapter", step, rule });
  add(1, { kind: "choice", node: 14, variable: "region", options: ["North", "South"] });
  add(1, { kind: "stream", node: 18, messages: ["Preparing", "Ready to export"], intervalMs: 180 });
  add(1, { kind: "put", key: "report", collection: "reports", value: "Region {{region}} / {{sample15}}" });
  for (const node of [22, 23, 24]) {
    if (node !== 24)
      add(1, {
        kind: "hotspot",
        node,
        x: 0.48,
        y: 0.2,
        width: 0.5,
        height: 0.55,
        destination: "results",
        label: node === 22 ? "Chart details" : "Partner details",
      });
    add(1, { kind: "image", node, asset: "bookings" });
  }
  add(2, { kind: "rows", node: 27, collection: "reports", items: ["January", "February", "March"], pageSize: 2 });
  changes.push({ kind: "bind", step: 2, node: 28, template: "Sample text · {{sample15_content}}" });
  const capture = applyProposals(
    {
      ...source,
      assets: [
        {
          url: "urn:bookings",
          id: "bookings",
          mime: "image/png",
          dataUrl: "data:image/png;base64," + png.toString("base64"),
        },
      ],
    },
    changes,
  );
  const archive = await zip(capture);
  const html = browserCaptureInteractiveHtml(await importBrowserCapture(archive), runtime);
  const file = path.join(out, "adapter-lab.html");
  await writeFile(file, html);
  const page = await browser.newPage({ offline: true, viewport: { width: 1160, height: 980 } });
  t.after(() => page.close());
  const http = [],
    errors = [];
  page.setDefaultTimeout(5000);
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) http.push(r.url());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url(file));
  const frame = surface(page);
  const choice = frame.getByLabel("Practice choice"),
    upload = frame.getByLabel("Choose a sample file");
  await expect(frame.locator("[data-tourkit-adapter=image] img")).toHaveCount(3);
  await expect(frame.locator("input[type=file]")).toBeHidden();
  await btn(frame, "Include notes").click();
  await expect(btn(frame, "Include notes")).toHaveAttribute("aria-pressed", "true");
  await choice.selectOption("South");
  await upload.selectOption("example.txt");
  await expect(frame.getByText("Ready to export")).toBeVisible();
  await btn(frame, "Save result.txt").click();
  await page.getByText("result.txt", { exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), btn(page, "Download result.txt").click()]);
  assert.equal(download.suggestedFilename(), "result.txt");
  assert.equal(await readFile(await download.path(), "utf8"), "Region South / example.txt / true");
  await btn(page, "Next tutorial step").click();
  await expect(frame.getByText("Sample text · Synthetic practice sample")).toBeVisible();
  await btn(frame, "More rows").click();
  await expect(frame.getByText("Region South / example.txt")).toBeVisible();
  await btn(frame, "Previous rows").click();
  await expect(frame.getByText("January")).toBeVisible();
  await btn(page, "Previous tutorial step").click();
  await expect(choice).toHaveValue("South");
  for (const region of ["Chart details", "Partner details"]) {
    await btn(page, "Reset").click();
    await expect(choice).toHaveValue("");
    await expect(page.getByText("Practice files")).toHaveCount(0);
    await expect(btn(frame, "Include notes")).toHaveAttribute("aria-pressed", "false");
    await btn(frame, region).click();
    await btn(frame, "More rows").click();
    await expect(frame.locator("li")).toHaveCount(1);
  }
  assert.deepEqual(http, []);
  assert.deepEqual(errors, []);
  if (process.env.TOURKIT_LAB_OUTPUT) {
    await writeFile(path.join(process.env.TOURKIT_LAB_OUTPUT, "adapter-lab.html"), html);
    await writeFile(path.join(process.env.TOURKIT_LAB_OUTPUT, "adapter-lab.tourkit"), archive);
  }
});

test("Studio imports a reviewed fallback and records a drawn region at mobile width", async (t) => {
  const p = await browser.newPage({ offline: true, viewport: { width: 390, height: 890 } });
  p.setDefaultTimeout(5000);
  t.after(() => p.close());
  await p.goto(url("dist-capture-studio/studio.html"));
  await p
    .getByLabel("Import capture package")
    .setInputFiles({ name: "lab.tourkit", mimeType: "application/zip", buffer: await zip(source) });
  await expect(p.locator(".tk-capture-step-tile")).toHaveCount(2);
  await btn(p, "Analyze and reconstruct").click();
  const dialog = p.getByRole("dialog");
  await dialog.getByText("Screen inventory and custom rules").click();
  await dialog.getByLabel("Visual target").selectOption("23");
  await dialog.getByLabel("Fallback PNG").setInputFiles({ name: "reviewed.png", mimeType: "image/png", buffer: png });
  await dialog.getByLabel("When clicked").selectOption("results");
  const preview = dialog.locator(".tk-reconstruct-image");
  await preview.scrollIntoViewIfNeeded();
  const rect = await preview.boundingBox();
  const move = (x, y) => p.mouse.move(rect.x + x * rect.width, rect.y + y * rect.height, { steps: 3 });
  await move(0.1, 0.2);
  await p.mouse.down();
  await move(0.6, 0.8);
  await p.mouse.up();
  await btn(p, "Add visual fallback").click();
  await expect(dialog.getByRole("status")).toContainText("Visual fallback added");
  await btn(p, "Apply 5 changes").click();
  const [download] = await Promise.all([p.waitForEvent("download"), btn(p, "Save package").click()]);
  const result = await importBrowserCapture(await readFile(await download.path()));
  const hit = result.steps[0].rules.find((rule) => rule.kind === "hotspot");
  assert.equal(hit.node, 23);
  assert.ok(Math.abs(hit.width - 0.5) < 0.04 && Math.abs(hit.height - 0.6) < 0.04);
  assert.equal(result.assets[0].dataUrl, "data:image/png;base64," + png.toString("base64"));
});

function demo(type, expression) {
  const html =
    '<!doctype html><button data-tourkit-explore onclick="this.hidden=true;document.forms[0].hidden=false">Start</button><form hidden><input type="' +
    type +
    '" step="any"><button type="submit">Save</button><output>Waiting</output></form><script>document.forms[0].onsubmit=e=>{e.preventDefault();const value=document.querySelector("input").value;document.querySelector("output").textContent=value?(' +
    expression +
    '):"Enter a value."}</script>';
  return {
    format: "tourkit-local-demo",
    version: 1,
    origin: "http://127.0.0.1:4444",
    entry: "/",
    files: [{ path: "/", mime: "text/html", base64: Buffer.from(html).toString("base64") }],
    fixtures: [],
  };
}
for (const [name, type, expression] of [
  ["arithmetic", "number", '"Price $"+(Number(value)*3+1).toFixed(2)'],
  ["text", "text", '"Saved "+value'],
]) {
  test("repairs and compares " + name + " on a second page using two held-out examples", async () => {
    const { report, capture } = await reconstructDemo(browser, demo(type, expression));
    assert.equal(report.status, "Verified", report.reason);
    assert.equal(report.heldOut.length, 2);
    assert.equal(report.rounds.length, 2);
    assert.ok(report.rounds[0].rows.some((r) => !r.match));
    assert.ok(report.rounds[1].rows.every((r) => r.match));
    assert.equal(report.explored[0].hasForm, true);
    assert.ok(capture.steps[2].bindings);
  });
}
test("unseen nonlinear calculation fails verification and writes only evidence", async () => {
  const result = await reconstructDemo(browser, demo("number", "Number(value)**2"));
  assert.equal(result.report.status, "Unresolved");
  assert.ok(result.report.rounds[1].rows.some((r) => !r.match && r.value === "9"));
  const location = path.join(out, "unresolved");
  await writeReconstruction(result, location);
  assert.deepEqual(await readdir(location), ["evidence.json"]);
  if (process.env.TOURKIT_LAB_OUTPUT)
    await writeFile(path.join(process.env.TOURKIT_LAB_OUTPUT, "unresolved.json"), JSON.stringify(result.report, null, 2));
});

test("a compatible model can supply a new rule without seeing the two holdouts", async (t) => {
  const { createServer } = await import("node:http");
  const calls = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const inventory = JSON.parse(JSON.parse(body).messages[1].content);
    calls.push(inventory);
    const bind = inventory.candidates.find((c) => c.kind === "bind");
    const decision = inventory.examples
      ? {
          accept: [1, 2],
          add: [
            {
              kind: "adapter",
              step: 2,
              rule: {
                kind: "calculate",
                left: "answer",
                right: "answer",
                operator: "multiply",
                variable: "squared",
                decimals: 2,
              },
            },
            { kind: "bind", step: 3, node: bind.node, template: "{{squared}}" },
          ],
        }
      : { accept: "all", add: [] };
    res
      .writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(decision) } }] }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const settings = {
    provider: "compatible",
    model: "test",
    endpoint: "http://127.0.0.1:" + server.address().port + "/v1/chat/completions",
  };
  const result = await reconstructDemo(browser, demo("number", "(Number(value)**2).toFixed(2)"), settings, true);
  assert.equal(result.report.status, "Verified", result.report.reason);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].examples, undefined);
  assert.deepEqual(
    calls[1].examples.map((e) => e.value),
    ["", "2", "4"],
  );
  assert.deepEqual(result.report.heldOut, ["9", "1.5"]);
  assert.equal(result.capture.steps[1].rules[0].variable, "squared");
});

test("missing startup services cannot produce a verified lesson", async () => {
  const archive = demo("text", '"Hello "+value');
  archive.files[0].base64 = Buffer.from(
    '<img src="/not-recorded.png">' + Buffer.from(archive.files[0].base64, "base64").toString(),
  ).toString("base64");
  const result = await reconstructDemo(browser, archive);
  assert.equal(result.report.status, "Unresolved");
  assert.match(result.report.reason, /absent|unavailable/);
  assert.equal(result.html, undefined);
});
