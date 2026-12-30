/** Real-browser check of the step card and highlight around a dialog that a step opens. */
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";

const output = path.resolve(process.env.TUTORIAL_DIALOG_EXAMPLE_DIR ?? ".tmp-tourkit-dialog-example");
const types = { ".js": "text/javascript", ".css": "text/css" };

async function open(t, { viewport, dim = false }) {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    try {
      let body = await readFile(path.join(output, pathname === "/" ? "index.html" : path.basename(pathname)), "utf8");
      if (dim && pathname.endsWith(".js")) {
        const dimmed = body.replace(/spotlightStyle:(\s*)"glow",(\s*)interaction:/, 'spotlightStyle:$1"dim",$2interaction:');
        assert.notEqual(dimmed, body, "the example's spotlight style is authored where this test changes it");
        body = dimmed;
      }
      response.writeHead(200, { "content-type": types[path.extname(pathname)] ?? "text/html" }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const browser = await chromium.launch({ ...(executablePath ? { executablePath, args: ["--no-sandbox"] } : {}) });
  t.after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(8_000);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  return page;
}

/** How much of the dialog the card hides, from 0 to 1. */
const hidden = (page) => page.evaluate(() => {
  const dialog = document.querySelector('[role="dialog"][aria-modal="true"]').getBoundingClientRect();
  const card = document.querySelector('.tourkit-step-card').getBoundingClientRect();
  const width = Math.max(0, Math.min(card.right, dialog.right) - Math.max(card.left, dialog.left));
  const height = Math.max(0, Math.min(card.bottom, dialog.bottom) - Math.max(card.top, dialog.top));
  return width * height / (dialog.width * dialog.height);
});
const ringOpacity = (page) => page.getByTestId("tutorial-spotlight").evaluate((ring) => ring.style.opacity);
const start = (page, name) => page.getByRole("button", { name, exact: true }).first().click();

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`Watch keeps its card off the dialog a step opens at ${viewport.width}px`, { timeout: 60_000 }, async (t) => {
    const page = await open(t, { viewport });
    await start(page, "Watch");
    const dialog = page.getByRole("dialog", { name: "New project", exact: true });
    await dialog.waitFor();
    await page.getByRole("button", { name: "Pause tutorial", exact: true }).click();
    await expect(page.locator(".tourkit-step-card")).toContainText("Open the creation dialog");
    // A phone has no free space as tall as the card: there it goes to the bottom, below the form's fields.
    await expect.poll(() => hidden(page)).toBeLessThanOrEqual(viewport.width < 600 ? 0.2 : 0);
    await expect.poll(() => ringOpacity(page)).toBe("0");
    // The next step works inside the dialog, so its control is highlighted again.
    await page.getByRole("button", { name: "Next tutorial step", exact: true }).click();
    await expect(page.locator(".tourkit-step-card")).toContainText("Name your project");
    await expect.poll(() => ringOpacity(page)).toBe("1");
  });
}

test("a dimmed Watch step lights the dialog it opens", { timeout: 60_000 }, async (t) => {
  const page = await open(t, { viewport: { width: 1280, height: 800 }, dim: true });
  await start(page, "Watch");
  const dialog = page.getByRole("dialog", { name: "New project", exact: true });
  await dialog.waitFor();
  await page.getByRole("button", { name: "Pause tutorial", exact: true }).click();
  await expect.poll(() => hidden(page)).toBe(0);
  // Inside the hole in the dim layer: a point near each corner of the dialog.
  await expect.poll(() => page.evaluate(() => {
    const box = document.querySelector('[role="dialog"][aria-modal="true"]').getBoundingClientRect();
    const dim = document.querySelector(".driver-overlay path");
    const svg = dim.ownerSVGElement;
    return [[12, 12], [box.width - 12, box.height - 12]].every(([x, y]) => {
      const point = svg.createSVGPoint();
      point.x = box.left + x; point.y = box.top + y;
      return !dim.isPointInFill(point.matrixTransform(dim.getScreenCTM().inverse()));
    });
  })).toBe(true);
});

test("Practice still points at the button before its dialog opens, then moves on", { timeout: 60_000 }, async (t) => {
  const page = await open(t, { viewport: { width: 1280, height: 800 } });
  await start(page, "Practice");
  await expect(page.locator(".tourkit-step-card")).toContainText("Open the creation dialog");
  await expect.poll(() => ringOpacity(page)).toBe("1");
  await page.locator('[data-tutorial-id="projects.add"]').click();
  await expect(page.locator(".tourkit-step-card")).toContainText("Name your project");
  await expect.poll(() => ringOpacity(page)).toBe("1");
});
