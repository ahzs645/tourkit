/** The built Capture Studio in a browser, for the end-to-end tests. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { buildCaptureStudio } from "./build-capture-studio.mjs";

const TYPES = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };

export async function openCaptureStudio(t, output) {
  await buildCaptureStudio(output);
  const server = createServer(async (request, response) => {
    const file = path.resolve(output, decodeURIComponent(new URL(request.url, "http://localhost").pathname).replace(/^\/+/, "") || "index.html");
    if (!file.startsWith(`${output}${path.sep}`)) { response.writeHead(403).end(); return; }
    try {
      const bytes = await readFile(file);
      response.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "text/html" }).end(bytes);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  // Before the browser: a server left open keeps a failed run from ending.
  t.after(async () => { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); });
  const executablePath = process.env.TOURKIT_TEST_CHROMIUM ?? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath, args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote"] } : {}) });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  /** Saves what an action downloads, and returns where. */
  const download = async (action) => {
    const event = page.waitForEvent("download");
    await action();
    const file = path.join(output, (await event).suggestedFilename());
    await (await event).saveAs(file);
    return file;
  };
  const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
  /** The page inside a player or the editor's stage. */
  const screenOf = (scope) => scope.frameLocator('iframe[title$=" — captured interface"]').frameLocator(".replayer-wrapper > iframe");
  return { browser, page, errors, download, button, screenOf };
}
