import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium, expect } from "@playwright/test";
import { buildWordPressWorkshop } from "./build-wordpress-workshop.mjs";
import { resolveWordPressVersion } from "./wordpress-version.mjs";

test("WordPress version selection pins exact releases and resolves latest to the stable upgrade", async () => {
  const offline = () => assert.fail("Exact releases should bypass the version API");
  for (const [requested, resolved] of [["6.0", "6.0"], ["7.0.0", "7.0"], ["7.0.9", "7.0.9"]]) {
    assert.equal(await resolveWordPressVersion(requested, offline), resolved);
  }
  const versionResponse = async url => {
    assert.equal(new URL(url).hostname, "api.wordpress.org");
    return { offers: [
      { response: "autoupdate", locale: "en_US", version: "6.0.19" },
      { response: "upgrade", locale: "en_US", version: "7.1.5" },
    ] };
  };
  assert.equal(await resolveWordPressVersion("latest", versionResponse), "7.1.5");
  await assert.rejects(resolveWordPressVersion("7.0-beta1", offline), /Choose a WordPress release/);
  await assert.rejects(resolveWordPressVersion("latest", async () => ({ offers: [] })), /specify an exact release/);
});

test("the static workshop serves local queries and renders each plugin's admin icon offline", { timeout: 90000 }, async () => {
  const output = await mkdtemp(path.join(tmpdir(), "tourkit-workshop-test-"));
  let browser;
  try {
    await buildWordPressWorkshop(output);
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
    const page = await browser.newPage({ offline: true });
    const origin = "https://workshop.test";
    const requests = [];
    page.on("request", request => requests.push(request.url()));
    await page.route(origin + "/**", route => {
      const pathname = new URL(route.request().url()).pathname;
      const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp" };
      return route.fulfill({ path: path.join(output, pathname), contentType: type[path.extname(pathname)] });
    });
    await page.goto(origin + "/index.html#builder");
    const wordpressVersion = page.getByRole("combobox", { name: /^WordPress version/ });
    for (const requested of ["6.0", "7.0", "latest"]) {
      await wordpressVersion.fill(requested);
      assert.equal(await wordpressVersion.evaluate(input => input.checkValidity()), true);
    }
    await wordpressVersion.fill("7.0-beta1");
    assert.equal(await wordpressVersion.evaluate(input => input.checkValidity()), false);
    await page.getByRole("link", { name: "Query demo" }).click();
    const result = page.locator("#response");
    await expect(result).toContainText("X-WP-Total: 2");
    await page.getByLabel("GET request path").fill("/wp-json/wp/v2/events?search=field&per_page=1&page=2");
    await page.getByRole("button", { name: "Run query" }).click();
    await expect(result).toContainText("Field notes workshop");
    await expect(result).not.toContainText("Field station open day");
    await page.getByLabel("GET request path").fill("/wp-json/unknown");
    await page.getByRole("button", { name: "Run query" }).click();
    await expect(result).toContainText("HTTP 404");
    await page.getByRole("button", { name: "Try team members" }).click();
    await expect(result).toContainText("Mira Chen");
    assert.ok(!requests.some(url => url.includes("/wp-json/")));
    for (const [slug, icon] of [["research-team", "dashicons-groups"], ["campus-manager", "dashicons-calendar-alt"]]) {
      requests.length = 0;
      const url = origin + "/" + slug + "/index.html";
      await page.goto(url);
      const frame = page.frameLocator('iframe[title$="captured interface"]').frameLocator(".replayer-wrapper > iframe");
      const rendered = await frame.locator("#adminmenu ." + icon).first().evaluate(async element => {
        const style = getComputedStyle(element, "::before");
        const glyph = style.content.replace(/^"|"$/g, "");
        const faces = await document.fonts.load("20px dashicons", glyph);
        return { glyph, family: style.fontFamily, loaded: faces.some(face => face.status === "loaded") };
      });
      assert.match(rendered.family, /dashicons/i);
      assert.match(rendered.glyph, /^[\uE000-\uF8FF]$/);
      assert.ok(rendered.loaded, "Browser must decode the bundled font for the actual menu glyph");
      assert.deepEqual(requests.filter(url => /^https?:/.test(url)), [url]);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const copy = await page.locator(".tk-capture-lesson-copy").boundingBox();
    const controls = await page.getByRole("button", { name: "Watch demonstration" }).boundingBox();
    assert.ok(copy && controls && copy.width >= 240 && controls.y >= copy.y + copy.height,
      "Narrow layouts should keep the instructions readable and place controls below them");
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});
