/** Only run trusted synthetic local demo code. Never interpret an ordinary
 * .tourkit package as an executable archive. */
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createJiti } from "jiti";
import { chromium } from "@playwright/test";

const jiti = createJiti(import.meta.url);
const { demoMime, demoPath } = await jiti.import("../apps/recorder-extension/demo.ts");
const { createTutorialServiceSimulator } = await jiti.import("../simulation/index.ts");
const { importBrowserCapture } = await jiti.import("../browser-capture/archive.ts");

export async function openLocalDemo(browser, archive, lesson) {
  const { origin, entry, files, fixtures } = archive;
  if (archive.format !== "tourkit-local-demo" || archive.version !== 1 ||
      !entry || demoPath(origin + entry, origin) !== entry || !Array.isArray(files) || files.length > 500 ||
      !files.some(file => file.path === entry && file.mime === "text/html")) throw new Error("Missing local demo entry document.");
  const resources = new Map();
  for (const file of files) {
    if (demoPath(origin + file.path, origin) !== file.path || !demoMime.test(file.mime) || file.base64.length > 3000000) throw new Error("Invalid local resource.");
    resources.set(file.path, file);
  }
  const missing = [];
  const services = lesson?.services ?? { fixtures };
  const api = createTutorialServiceSimulator({ ...services, origin, onUnhandled: req => missing.push(req.url) });
  const context = await browser.newContext({ offline: true, serviceWorkers: "block", acceptDownloads: false });
  await context.routeWebSocket("**/*", socket => {
    const url = new URL(socket.url());
    const frames = url.protocol === "ws:" && url.host === new URL(origin).host ? archive.sockets?.[url.pathname] : null;
    if (Array.isArray(frames)) for (const frame of frames) socket.send(JSON.stringify(frame));
    else { missing.push(socket.url()); void socket.close(); }
  });
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) { missing.push(url.origin); return route.abort(); }
    const key = url.pathname + url.search;
    const file = resources.get(demoPath(url.href, origin));
    if (file && request.method() === "GET") {
      return route.fulfill({ contentType: file.mime, body: Buffer.from(file.base64, "base64") });
    }
    const stream = archive.eventStreams?.[key];
    if (Array.isArray(stream) && request.resourceType() === "eventsource") {
      return route.fulfill({ contentType: "text/event-stream", body: stream.map(item => "data: " + JSON.stringify(item) + "\n\n").join("") });
    }
    if (!["fetch", "xhr"].includes(request.resourceType())) {
      missing.push(key);
      return route.abort();
    }
    const reply = await api.fetch(url, { method: request.method(), body: request.postData() });
    return route.fulfill({ status: reply.status, contentType: "application/json", body: await reply.text() });
  });
  const page = await context.newPage();
  // A full restart must also clear client state used before the first request.
  await page.exposeFunction("tourkitRestartLocalDemo", () => { void reset().catch(() => {}); });
  await page.addInitScript(() => {
    if (window !== window.top) return;
    window.addEventListener("keydown", event => {
      if (event.altKey && event.shiftKey && event.code === "KeyR") {
        event.preventDefault();
        window.tourkitRestartLocalDemo();
      }
    }, true);
  });
  const cdp = await context.newCDPSession(page);
  async function reset() {
    await page.goto("about:blank");
    await cdp.send("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
    api.reset();
    await context.clearCookies();
    await page.goto(origin + entry);
  }
  try { await reset(); } catch (error) { await context.close(); throw error; }
  return { context, page, reset, missing, api };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [, , trust, file, capture] = process.argv;
  if (trust !== "--trust-local-demo" || !file) throw new Error("Usage: npm run replay:demo -- --trust-local-demo local-demo.json [reviewed.tourkit]");
  const archive = JSON.parse(await readFile(file, "utf8"));
  const lesson = capture && await importBrowserCapture(new Uint8Array(await readFile(capture)));
  const browser = await chromium.launch({ headless: false, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  try {
    const { page, missing } = await openLocalDemo(browser, archive, lesson);
    console.log("Local demo running with network access disabled. Press Alt+Shift+R to reset. Close the page to finish.");
    await page.waitForEvent("close", { timeout: 0 });
    console.log("Unmatched requests:", missing.length);
  } finally { await browser.close(); }
}
