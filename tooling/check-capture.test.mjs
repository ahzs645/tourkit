/** A recorded lesson checked against its site, then against the same site after somebody changed it. */
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import { captureCheckMarkdown, checkCapture } from "./check-capture.mjs";

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const executablePath = process.env.TOURKIT_TEST_CHROMIUM ?? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

const CURRENT = { open: "New project", dialog: true, next: "/done", done: 200 };
const site = ({ open, dialog, next }) => `<!doctype html><title>Projects</title>
  <a href="/help">Help</a>${open ? `<button id="new" onclick="document.querySelector('form').hidden=false">${open}</button>` : ""}
  ${dialog ? `<form hidden onsubmit="event.preventDefault();fetch('/create?name='+encodeURIComponent(this.elements.name.value),{method:'POST'}).then(()=>location.href='${next}')">
    <label>Project name <input id="name" required></label><label>Size <select id="size"><option>Small</option><option>Large</option></select></label>
    <button>Create</button></form>` : ""}`;

test("a lesson is checked against the site it was recorded on", { timeout: 60_000 }, async (t) => {
  const jiti = createJiti(import.meta.url, { fsCache: false });
  const { createWrittenLesson } = await jiti.import("../browser-capture/scene.ts");
  const { exportBrowserCaptureZip } = await jiti.import("../browser-capture/archive.ts");
  const { parseBrowserCapture } = await jiti.import("../browser-capture/validation.ts");
  let now = CURRENT;
  let created = 0;
  let lastName = "Spring launch";
  const server = createServer((request, response) => {
    if (request.url.startsWith("/create")) { created++; lastName = decodeURIComponent(request.url.split("=")[1]); response.end(); return; }
    if (request.url.startsWith("/done")) { response.writeHead(now.done, { "Content-Type": "text/html" }).end(`<h1>Created</h1><button id=share>Share</button><a href="/">Open ${lastName} from the list</a>`); return; }
    response.writeHead(200, { "Content-Type": "text/html" }).end(site(now));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const folder = await mkdtemp(path.join(os.tmpdir(), "tourkit-check-"));
  t.after(async () => { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); await rm(folder, { recursive: true, force: true }); });

  const written = createWrittenLesson({ steps: [{ title: "Read this first", instruction: "" }], problems: [] });
  const target = (label, role, selector) => ({ nodeId: 1, documentId: "home", label, role, ...(selector ? { selector } : {}) });
  const step = (id, title, action, on, rest = {}) => ({ id, title, instruction: "", atMs: 0, action, sourceDocumentId: "home", ...(on ? { target: on } : {}), ...rest });
  const lesson = parseBrowserCapture({
    ...written, pages: [{ id: "home", origin: "http://recorded.example", path: "/" }, { id: "done", origin: "http://recorded.example", path: "/done" }, ...written.pages],
    steps: [
      written.steps[0],
      step("open", "Start a project", "click", target("New project", "button", '[id="new"]')),
      step("name", "Name it", "input", target("Project name", "textbox", '[id="name"]')),
      step("size", "Choose a size", "change", target("Size SmallLarge", "combobox", '[id="size"]')),
      step("create", "Create it", "click", target("Create", "button")),
      step("share", "Share it", "continue", { ...target("Share", "button", '[id="share"]'), documentId: "done" }, { sourceDocumentId: "done" }),
      // Named after what the author typed while recording.
      step("reopen", "Open it", "click", { ...target("Open Spring launch from the list", "link"), documentId: "done" }, { sourceDocumentId: "done" }),
      step("old", "An old step", "click", target("Gone", "button"), { disabled: true }),
    ],
  });
  const check = async (changes, options) => {
    now = { ...CURRENT, ...changes };
    return checkCapture(lesson, { baseUrl, timeout: 700, executablePath, ...options });
  };
  const statuses = (report) => Object.fromEntries(report.steps.map((item) => [item.id, item.status]));
  const detail = (report, id) => report.steps.find((item) => item.id === id).detail;
  const [reading] = lesson.steps;

  // Reading only: the site is untouched, and what sits behind a dialog is left open rather than called broken.
  const read = await check();
  assert.deepEqual(statuses(read), { [reading.id]: "not-checked", open: "found", name: "not-checked", size: "not-checked", create: "not-checked", share: "found", reopen: "found", old: "not-checked" });
  assert.match(detail(read, "name"), /--act/);
  assert.equal(created, 0);

  const all = { [reading.id]: "not-checked", open: "found", name: "found", size: "found", create: "found", share: "found", reopen: "found", old: "not-checked" };
  assert.deepEqual(statuses(await check({}, { act: true })), all);
  assert.equal(created, 1);

  // Each change to the site names exactly the steps it affects.
  const renamed = await check({ open: "Add project" }, { act: true });
  assert.deepEqual(statuses(renamed), { ...all, open: "changed" });
  assert.equal(detail(renamed, "open"), "It is now called “Add project”, not “New project”.");

  lastName = "Spring launch";
  const removed = await check({ open: "" }, { output: path.join(folder, "removed") });
  assert.deepEqual([statuses(removed).open, statuses(removed).share], ["missing", "found"]);
  await access(path.join(folder, "removed", removed.steps[1].screenshot));
  const stopped = statuses(await check({ open: "" }, { act: true }));
  assert.deepEqual(stopped, { ...all, open: "missing", name: "not-checked", size: "not-checked", create: "not-checked" });

  const rerouted = await check({ next: "/elsewhere" }, { act: true });
  assert.deepEqual(statuses(rerouted), { ...all, share: "changed" });
  assert.equal(detail(rerouted, "share"), "The step before it led to /elsewhere, not /done.");

  const failing = await check({ done: 500 });
  assert.deepEqual([statuses(failing).share, detail(failing, "share")], ["missing", "/done answered with error 500."]);
  assert.match(captureCheckMarkdown(failing), /\| 6\. Share it \| Missing \| \/done answered with error 500\. \|/);

  // The command itself, from a saved package.
  const file = path.join(folder, "lesson.tourkit");
  await writeFile(file, new Uint8Array(await (await exportBrowserCaptureZip(lesson)).arrayBuffer()));
  const command = (...args) => new Promise((resolve) => execFile(process.execPath, [path.join(kit, "tooling/check-capture.mjs"), ...args],
    { env: { ...process.env, ...(executablePath ? { PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH: executablePath } : {}) } }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr })));
  lastName = "Spring launch";
  now = { ...CURRENT, open: "Add project" };
  const args = [file, "--base-url", baseUrl, "--timeout", "700"];
  const [plain, strict, wrong] = await Promise.all([command(...args, "--output", path.join(folder, "report")), command(...args, "--strict"), command(file)]);
  assert.deepEqual([plain.code, strict.code, wrong.code], [0, 1, 2], plain.stderr);
  assert.match(plain.stdout, /2 found, 1 changed, 0 missing/);
  assert.equal(JSON.parse(await readFile(path.join(folder, "report/report.json"), "utf8")).summary.changed, 1);
});
