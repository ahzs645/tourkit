/** Real Chromium checks for the untrusted-DOM replay boundary and learner state. */
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const text = (id, textContent) => ({ type: 3, id, textContent });
const element = (id, tagName, attributes = {}, childNodes = []) => ({ type: 2, id, tagName, attributes, childNodes });
const missingBorder = ["top", "right", "bottom", "left"].map((side) => `border-${side}-style: ; border-${side}-width: ;`).join(" ");
const primerStyles = `
button{background-color:rgb(12,34,56);color:white}
.prc-Button-ButtonBase-example { appearance: none; ${missingBorder} border-color: var(--button-default-borderColor-rest,#d1d9e0); }
.Button { height: var(--control-medium-size,32px); color: var(--button-default-fgColor-rest,#222); ${missingBorder} border-color: transparent; }
.Button--secondary { border-color: var(--button-default-borderColor-rest,#d1d9e0); }
.QueryBuilder-StyledInput { ${missingBorder} border-color: var(--control-borderColor-rest,#d1d9e0); }
.QueryBuilder-Input { border: 0; }
.Button--borderless { border-width: 0; }
`;

function fixture() {
  const node = (result = false) => ({ type: 0, id: 1, childNodes: [element(2, "html", {}, [
    element(3, "head", {}, [element(8, "style", {}, [text(9, `@import "https://capture-source.invalid/import";body{font:16px sans-serif;padding:24px}input,button{margin:8px;padding:8px}.leak{background-image:u\\72l(https://capture-source.invalid/escaped)}`)]), element(20, "link", { _cssText: primerStyles })]),
    element(4, "body", { onload: "parent.parent.__sourceExecuted=true" }, [
      element(5, "input", { id: "name", type: "text", value: result ? "Recorded result" : "Recorded", "aria-label": "Project name" }),
      element(6, "button", { id: "save", class: "prc-Button-ButtonBase-example", onclick: 'fetch("https://capture-source.invalid/click")' }, [text(7, "Save")]),
      element(10, "p", { id: "result", class: "leak" }, [text(11, result ? "Saved result" : "Start state")]),
      element(12, "script", {}, [text(13, 'parent.parent.__sourceExecuted=true;fetch("https://capture-source.invalid/script")')]),
      element(14, "img", { src: "https://capture-source.invalid/image", onerror: "parent.parent.__sourceExecuted=true" }),
      element(15, "iframe", { src: "https://capture-source.invalid/frame", srcdoc: '<script>parent.parent.parent.__sourceExecuted=true</script>' }),
      element(30, "button", { id: "sort", class: "Button Button--secondary" }, [text(31, "Sort by")]),
      element(32, "button", { id: "borderless", class: "Button Button--borderless" }, [text(33, "Borderless")]),
      element(34, "div", { class: "QueryBuilder-StyledInput" }, [element(35, "input", { type: "text", class: "QueryBuilder-Input" })]),
    ]),
  ])] });
  return {
    format: "tourkit-browser-capture", version: 1, id: "browser-fixture", title: "Browser fixture",
    createdAt: "2026-10-30T00:00:00.000Z", updatedAt: "2026-10-30T00:00:00.000Z",
    engine: { name: "rrweb", version: "2.2.0" }, viewport: { width: 1000, height: 650 }, privacy: { mode: "unreviewed" },
    pages: [{ id: "page-one", origin: "https://capture-source.invalid", path: "/form" }, { id: "page-two", origin: "https://capture-source.invalid", path: "/other" }],
    events: [
      { type: 4, timestamp: 1000, data: { href: "https://capture-source.invalid/form", width: 1000, height: 650 } },
      { type: 5, timestamp: 1000, data: { tag: "tourkit-document", payload: { documentId: "page-one" } } },
      { type: 2, timestamp: 1001, data: { node: node(), initialOffset: { left: 0, top: 0 } } },
      { type: 3, timestamp: 1300, data: { source: 0, adds: [], removes: [], texts: [{ id: 9, value: 'body{background-image:url("https://capture-source.invalid/mutated-css")}' }], attributes: [{ id: 14, attributes: { src: "https://capture-source.invalid/mutated-image", onerror: "parent.parent.__sourceExecuted=true" } }] } },
      { type: 3, timestamp: 1350, data: { source: 0, adds: [{ parentId: 3, nextId: null, node: element(21, "link", { rel: "preload", as: "style", href: "https://capture-source.invalid/deferred.css" }) }], removes: [], texts: [], attributes: [] } },
      { type: 3, timestamp: 1400, data: { source: 0, adds: [], removes: [], texts: [], attributes: [{ id: 21, attributes: { _cssText: '#save{border-radius:19px;background-image:url("https://capture-source.invalid/deferred-image")}' } }] } },
      { type: 2, timestamp: 1800, data: { node: node(true), initialOffset: { left: 0, top: 0 } } },
      { type: 5, timestamp: 2000, data: { tag: "end", payload: null } },
    ],
    steps: [
      { id: "enter", title: "Enter a practice name", instruction: "Type a name, then press Enter.", atMs: 10, action: "input", sourceDocumentId: "page-one", target: { nodeId: 5, documentId: "page-one" } },
      { id: "save", title: "Save the practice form", instruction: "Click Save.", atMs: 500, afterMs: 900, action: "click", sourceDocumentId: "page-one", target: { nodeId: 6, documentId: "page-one" } },
    ], warnings: [],
  };
}

test("captured DOM stays isolated while picking, input practice, seek and reset work", { timeout: 60_000 }, async (t) => {
  const bundled = await build({ stdin: { contents: `
    import { Replayer } from '@rrweb/replay';
    import { createBrowserCaptureReplay } from './browser-capture/replay';
    window.mountCapture=(capture,autoAdvance=true)=>{
      window.controller?.destroy(); window.actions=[]; window.completions=0; window.warnings=[]; window.picked=null;
      window.controller=createBrowserCaptureReplay({capture,root:document.getElementById('root'),autoAdvance,
        createReplayer:(events,options)=>new Replayer(events,options),
        onAction:action=>window.actions.push(action),onComplete:()=>window.completions++,onWarning:message=>window.warnings.push(message)});
      return window.controller.ready;
    };`, resolveDir: root, loader: "js" }, bundle: true, write: false, format: "iife", platform: "browser", logLevel: "silent" });
  const bundle = bundled.outputFiles[0].contents;
  const server = createServer((request, response) => {
    if (request.url === "/bundle.js") { response.writeHead(200, { "Content-Type": "text/javascript" }).end(bundle); return; }
    response.writeHead(200, { "Content-Type": "text/html" }).end('<!doctype html><html><body><main id="root" style="width:800px"></main><script src="/bundle.js"></script></body></html>');
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  t.after(async () => { await browser?.close(); server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); });
  const executablePath = process.env.TOURKIT_TEST_CHROMIUM ?? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath, args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote"] } : {}) });
  const page = await browser.newPage();
  const sourceRequests = [];
  const errors = [];
  page.on("request", (request) => { if (request.url().startsWith("https://capture-source.invalid")) sourceRequests.push(request.url()); });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate((capture) => window.mountCapture(capture), fixture());
  await page.waitForFunction(() => window.controller.getDocument()?.querySelector("#name"));
  const inner = page.frameLocator('iframe[title="Browser fixture — captured interface"]').frameLocator(".replayer-wrapper > iframe");
  assert.equal(await inner.locator("#save").evaluate((button) => getComputedStyle(button).backgroundColor), "rgb(12, 34, 56)", "rrweb inlineStylesheet CSS survives reconstruction.");
  await expect(inner.locator("#save")).toHaveCSS("border-top-width", "1px");
  await expect(inner.locator("#save")).toHaveCSS("border-top-style", "solid");
  await expect(inner.locator("#sort")).toHaveCSS("border-top-width", "1px");
  await expect(inner.locator("#sort")).toHaveCSS("border-top-style", "solid");
  await expect(inner.locator("#sort")).toHaveCSS("border-top-color", "rgb(209, 217, 224)");
  await expect(inner.locator(".QueryBuilder-StyledInput")).toHaveCSS("border-top-width", "1px");
  await expect(inner.locator(".QueryBuilder-StyledInput")).toHaveCSS("border-top-style", "solid");
  await expect(inner.locator(".QueryBuilder-Input")).toHaveCSS("border-top-width", "0px");
  await expect(inner.locator("#borderless")).toHaveCSS("border-top-width", "0px");
  await inner.getByLabel("Project name").fill("Learner name");
  assert.equal(await page.evaluate(() => window.controller.getCurrentIndex()), 0, "Typing must not advance after the first character.");
  await inner.getByLabel("Project name").press("Enter");
  await page.waitForFunction(() => window.controller.getCurrentIndex() === 1);
  assert.equal(await inner.getByLabel("Project name").inputValue(), "Learner name", "Learner input survives a checkpoint rebuild.");
  assert.equal(await inner.locator("#save").evaluate((button) => getComputedStyle(button).borderRadius), "19px", "A late stylesheet applies on a seek into incremental DOM.");
  const rect = await page.evaluate(() => window.controller.getTargetRect());
  assert.ok(rect && rect.width > 0 && rect.left >= 0 && rect.right <= 800, "Target geometry is measured in the scaled root.");
  await inner.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForFunction(() => window.controller.isComplete());
  assert.equal(await inner.locator("#result").innerText(), "Saved result", "Last action shows its recorded result.");
  assert.equal(await page.evaluate(() => window.completions), 1);
  assert.equal(await inner.getByLabel("Project name").inputValue(), "Learner name");
  await page.evaluate(() => window.controller.reset());
  await page.waitForFunction(() => window.controller.getCurrentIndex() === 0 && !window.controller.isComplete());
  assert.equal(await inner.getByLabel("Project name").inputValue(), "Recorded");
  assert.deepEqual(await page.evaluate(() => window.controller.getVariables()), {});

  await page.evaluate(() => window.controller.beginTargetPicking((target) => { window.picked = target; }));
  await inner.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForFunction(() => window.picked !== null);
  assert.equal(await page.evaluate(() => window.picked.nodeId), 6);
  assert.equal(await page.evaluate(() => window.controller.getCurrentIndex()), 0, "Picking does not run a step.");
  await page.evaluate(() => window.controller.endTargetPicking());

  // Use a real full-snapshot timestamp, with a later event at the same time.
  const practice = fixture();
  practice.steps[0].variable = "project";
  practice.steps[1].condition = { variable: "project", operator: "required", message: "A name is required", otherwise: "enter" };
  practice.steps[1].nextStepId = "done";
  practice.steps.push({ id: "done", title: "Done", instruction: "Review", atMs: 800, snapshotIndex: practice.events.findLastIndex(event => event.type === 2),
    action: "continue", bindings: [{ target: { nodeId: 10 }, template: "Added {{project}}" }] });
  await page.evaluate(capture => window.mountCapture(capture), practice);
  const name = inner.locator("#name");
  const save = inner.locator("#save");
  await save.click();
  assert.match(await page.evaluate(() => window.warnings.at(-1)), /unavailable/);
  await name.fill("  ");
  await name.press("Enter");
  await save.click();
  assert.equal(await page.evaluate(() => window.controller.getCurrentIndex()), 0);
  assert.equal(await page.evaluate(() => window.warnings.at(-1)), "A name is required");
  await page.evaluate(() => window.controller.retry());
  await name.fill("<b>Madrid</b>");
  await name.press("Enter");
  await save.click();
  assert.equal(await inner.locator("#result").innerText(), "Added <b>Madrid</b>");
  assert.equal(await inner.locator("#result b").count(), 0);
  await page.evaluate(() => window.controller.back());
  assert.equal(await page.evaluate(() => window.controller.getCurrentIndex()), 1);
  await page.evaluate(() => window.controller.reset());
  assert.deepEqual(await page.evaluate(() => window.controller.getVariables()), {});
  assert.equal(await inner.locator("#result").innerText(), "Start state");

  practice.steps[0].links = [{target:{nodeId:6},stepId:"done"}];
  await page.evaluate(capture => window.mountCapture(capture), practice);
  await save.click();
  assert.equal(await page.evaluate(() => window.controller.getCurrentIndex()), 2);
  await page.evaluate(() => window.controller.back());
  assert.equal(await page.evaluate(() => window.controller.getCurrentIndex()), 0);
  practice.steps[0].action = "key";
  practice.steps[0].key = "ArrowDown";
  practice.steps[0].focusNodeId = 5;
  await page.evaluate(capture => window.mountCapture(capture), practice);
  await page.waitForFunction(() => window.controller.getDocument()?.activeElement?.id === "name");
  await name.press("ArrowUp");
  assert.equal(await page.evaluate(() => window.controller.getCurrentIndex()), 0);
  await name.press("ArrowDown");
  assert.equal(await page.evaluate(() => window.controller.getCurrentIndex()), 1);

  const stale = fixture(); stale.steps[0].target.documentId = "page-two";
  await page.evaluate((capture) => window.mountCapture(capture, false), stale);
  await page.waitForFunction(() => window.controller.getDocument()?.querySelector("#name"));
  assert.equal(await page.evaluate(() => window.controller.getTargetElement()), null, "Reused rrweb node IDs cannot resolve across documents.");

  const edited = fixture();
  const dataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  edited.elementEdits = [
    { id: "step-color", stepId: "enter", target: { nodeId: 6, documentId: "page-one" }, color: "#123456", text: "Review" },
    { id: "page-color", target: { nodeId: 6, documentId: "page-one" }, color: "#456789" },
    { id: "wrong-page", target: { nodeId: 6, documentId: "page-two" }, text: "Other page" },
    { id: "image", stepId: "enter", target: { nodeId: 14, documentId: "page-one" }, image: { dataUrl, width: 1, height: 1, alt: "Replacement icon" } },
  ];
  await page.evaluate((capture) => window.mountCapture(capture, false), edited);
  await expect(inner.getByRole("button", { name: "Review", exact: true })).toHaveCSS("color", "rgb(18, 52, 86)");
  await expect(inner.getByAltText("Replacement icon")).toHaveAttribute("src", dataUrl);
  await page.evaluate(() => window.controller.seekStep(1));
  await expect(inner.getByRole("button", { name: "Save", exact: true })).toHaveCSS("color", "rgb(69, 103, 137)");
  await expect(inner.getByAltText("Replacement icon")).toHaveCount(0);
  await page.evaluate(() => window.controller.seekStep(0));
  await expect(inner.getByRole("button", { name: "Review", exact: true })).toHaveCSS("color", "rgb(18, 52, 86)");
  assert.equal(await page.evaluate(() => Boolean(window.__sourceExecuted)), false, "Source scripts and handlers never execute.");
  assert.deepEqual(sourceRequests, [], "Source origins receive no replay requests, including CSS mutations.");
  assert.deepEqual(errors, []);
});
