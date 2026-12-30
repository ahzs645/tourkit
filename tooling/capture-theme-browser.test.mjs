import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { buildCaptureStudio } from "./build-capture-studio.mjs";

const luminance = (colour) => { const [r, g, b] = colour.match(/[\d.]+/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
const paint = (locator) => locator.evaluate((element) => { const style = getComputedStyle(element); return { color: style.color, background: style.backgroundColor }; });

test("Capture Studio follows the system colour scheme and leaves the captured page alone", { timeout: 60_000 }, async (t) => {
  const output = await mkdtemp(path.join(tmpdir(), "tourkit-capture-theme-"));
  let browser;
  t.after(async () => { await browser?.close(); await rm(output, { recursive: true, force: true }); });
  await buildCaptureStudio(output);
  const executablePath = process.env.TOURKIT_TEST_CHROMIUM ?? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath, args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote"] } : {}) });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  // The page loads as a file, where its module script needs the classic form the single-file Studio uses.
  const classicPage = (await readFile(path.join(output, "index.html"), "utf8")).replace('<script type="module"', "<script defer");
  await page.route("**/index.html", async (route) => route.fulfill({ contentType: "text/html", body: classicPage }));
  await page.goto(pathToFileURL(path.join(output, "index.html")).href);
  await page.getByRole("button", { name: "Try a sample", exact: true }).click();
  const captured = page.frameLocator('iframe[title$=" — captured interface"]').frameLocator(".replayer-wrapper > iframe");
  const recording = async () => ({ page: await paint(captured.locator("body")), button: await paint(captured.getByRole("button", { name: "New project", exact: true })),
    canvas: (await paint(page.locator(".tk-capture-replay-canvas"))).background });
  await captured.getByRole("button", { name: "New project", exact: true }).waitFor();
  const inLight = await recording();
  const surfaces = () => Promise.all([page.locator(".tk-capture-header"), page.locator(".tk-capture-inspector"), page.getByLabel("Step title", { exact: true }),
    page.getByLabel("Advance after", { exact: true }), page.getByRole("button", { name: "Import", exact: true })].map(paint));
  for (const { color, background } of await surfaces()) assert.ok(luminance(background) > 0.9 && luminance(color) < 0.4, `${color} on ${background} in light`);

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass("dark");
  await expect(page.locator(".tk-capture-header")).toHaveCSS("background-color", "rgb(15, 23, 42)");
  // Shared controls fade between schemes, so wait for them to settle.
  await expect.poll(async () => (await surfaces()).every(({ color, background }) => luminance(background) < 0.15 && luminance(color) > 0.6)).toBe(true);
  assert.deepEqual(await recording(), inLight, "Dark mode must not recolour the recording.");

  // Dialogs open under <body>, outside the Studio's own element, and still need its tokens.
  await page.getByRole("button", { name: "Find and replace", exact: true }).click();
  const dialog = await paint(page.getByRole("dialog", { name: "Find and replace", exact: true }));
  assert.ok(luminance(dialog.background) < 0.15 && luminance(dialog.color) > 0.6);

  // A host sets its colours once on the root, here from a cascade layer, and dialogs and buttons follow.
  await page.addStyleTag({ content: "@layer base { :root { --tourkit-accent: rgb(0, 128, 0); --tourkit-bg: rgb(40, 20, 0); } }" });
  await expect(page.getByRole("dialog", { name: "Find and replace", exact: true })).toHaveCSS("background-color", "rgb(40, 20, 0)");
  await expect(page.locator(".tk-capture-header")).toHaveCSS("background-color", "rgb(40, 20, 0)");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Save package", exact: true })).toHaveCSS("background-color", "rgb(0, 128, 0)");

  // Emulation forces the scheme in every frame. A browser that is really dark shows whether
  // a recording with its own prefers-color-scheme rules would switch to them.
  const darkBrowser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ["--no-sandbox", "--disable-dev-shm-usage", "--blink-settings=preferredColorScheme=0"] });
  t.after(() => darkBrowser.close());
  const darkPage = await darkBrowser.newPage({ colorScheme: null });
  await darkPage.route("**/index.html", async (route) => route.fulfill({ contentType: "text/html", body: classicPage }));
  await darkPage.goto(pathToFileURL(path.join(output, "index.html")).href);
  await darkPage.getByRole("button", { name: "Try a sample", exact: true }).click();
  await expect(darkPage.locator("html")).toHaveClass("dark");
  const darkCaptured = darkPage.frameLocator('iframe[title$=" — captured interface"]').frameLocator(".replayer-wrapper > iframe");
  assert.equal(await darkCaptured.locator("body").evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches), false, "The recording must see the light scheme.");

  // Exported lessons carry this bundle: it must stay free of Tailwind and its base styles.
  const runtime = JSON.parse(await readFile(path.join(output, "player-runtime.json"), "utf8"));
  assert.ok(!/@layer (?:base|utilities)|--tw-|--color-/.test(runtime.css), "The learner's player carries Tailwind styles.");
  assert.ok(!/react-flow|xyflow/.test(runtime.css + runtime.javascript), "The learner's player carries the path map.");
});
