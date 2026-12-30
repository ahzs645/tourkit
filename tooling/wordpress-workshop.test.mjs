import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium, expect } from "@playwright/test";
import { PDFDocument, PDFName } from "@cantoo/pdf-lib";
import JSZip from "jszip";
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

test("Capture Studio downloads Document Kit reading guides and playable formats offline", {
  timeout: 90_000,
}, async () => {
  const output = await mkdtemp(path.join(tmpdir(), "tourkit-guide-test-"));
  let browser;
  try {
    await buildWordPressWorkshop(output);
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
    const page = await browser.newPage({ offline: true, viewport: { width: 1320, height: 890 } });
    const origin = "https://guides.test";
    const requests = [];
    page.on("request", request => requests.push(request.url()));
    await page.route(`${origin}/**`, route => {
      const pathname = new URL(route.request().url()).pathname;
      const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
      return route.fulfill({ path: path.join(output, pathname), contentType: type[path.extname(pathname)] });
    });
    await page.goto(`${origin}/research-team/studio/index.html`);
    await page.getByLabel("What should the learner do?").fill("Open the illustrated training screen.");
    await page.getByLabel("Replace screenshot").setInputFiles({ name: "fixture.png", mimeType: "image/png", buffer: await page.screenshot() });
    await page.getByLabel("Image description").fill("Synthetic tutorial editor");
    await page.getByLabel("Caption (optional)").fill("Training screen with sample data");
    await page.locator(".tk-capture-step-tile").filter({ hasText: "Create the starter team" }).click();
    await page.getByLabel("Include in published tutorial").uncheck();

    async function download(option, suffix) {
      if (option !== "Save package") await page.getByRole("button", { name: "More export options" }).click();
      const incoming = page.waitForEvent("download", { timeout: 8000 });
      await page.getByRole(option === "Save package" ? "button" : "menuitem", { name: option, exact: true }).click();
      const file = await incoming;
      assert.ok(file.suggestedFilename().endsWith(suffix));
      if (process.env.TOURKIT_GUIDE_ARTIFACTS) {
        await mkdir(process.env.TOURKIT_GUIDE_ARTIFACTS, { recursive: true });
        await file.saveAs(path.join(process.env.TOURKIT_GUIDE_ARTIFACTS, file.suggestedFilename()));
      }
      return readFile(await file.path());
    }

    const html = (await download("HTML reading guide", "-guide.html")).toString();
    assert.match(html, /dk-sheet/);
    assert.match(html, /Open the illustrated training screen/);
    assert.match(html, /alt="Synthetic tutorial editor"/);
    assert.match(html, /Training screen with sample data/);
    assert.match(html, /2\. Confirm multiple-team mode/);
    assert.doesNotMatch(html, /Create the starter team/);
    assert.match(html, /Content-Security-Policy/);

    const word = await JSZip.loadAsync(await download("Word guide", "-guide.docx"));
    const xml = await word.file("word/document.xml").async("string");
    assert.match(xml, /Open the illustrated training screen/);
    assert.match(xml, /Synthetic tutorial editor/);
    assert.match(xml, /Training screen with sample data/);
    assert.match(xml, /2\. Confirm multiple-team mode/);
    assert.doesNotMatch(xml, /Create the starter team/);
    assert.ok(word.file(/^word\/media\/.+\.png$/).length > 0);

    const pdf = await PDFDocument.load(await download("PDF guide", "-guide.pdf"));
    assert.equal(pdf.getTitle(), "Set up multiple research teams");
    assert.ok(pdf.catalog.get(PDFName.of("StructTreeRoot")), "The PDF should carry accessibility tags");
    assert.ok(pdf.context.enumerateIndirectObjects().some(([, object]) => object.dict?.get(PDFName.of("Subtype"))?.toString() === "/Image"));

    const markdown = (await download("Markdown guide", "-guide.md")).toString();
    assert.match(markdown, /2\. Confirm multiple-team mode/);
    assert.doesNotMatch(markdown, /Create the starter team/);
    const interactive = await download("Interactive HTML", ".html");
    assert.match(interactive.toString(), /tourkit-capture-data/);
    const archive = await JSZip.loadAsync(await download("Save package", ".tourkit"));
    const editable = JSON.parse(await archive.file("capture.json").async("string"));
    assert.ok(editable.steps.some(step => step.disabled && step.title === "Create the starter team"));
    await page.route(`${origin}/reading-guide.html`, route => route.fulfill({ body: html, contentType: "text/html" }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/reading-guide.html`);
    await expect(page.getByRole("heading", { name: "1. Open team settings" })).toBeVisible();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(requests.every(url => url.startsWith(`${origin}/`)));
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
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
      const ring = page.locator(".tk-capture-target-ring");
      const button = name => page.getByRole("button", { name, exact: true });
      const clickTarget = async () => {
        await expect(ring).toBeVisible();
        const box = await ring.boundingBox();
        assert.ok(box && box.width > 8 && box.height > 8);
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      };
      await clickTarget();
      await expect(page.locator(".tk-capture-step-number")).toHaveText("2");
      if (slug === "research-team") {
        await expect(frame.locator("input[name=rtm_starter_name]")).toBeVisible();
        await frame.locator('form:has(input[name=rtm_starter_name]) input[type=submit]').click();
        await expect(page.locator(".tk-capture-step-number")).toHaveText("3");
        await expect(frame.locator("input[name=rtm_starter_name]")).toHaveCount(0);
        await expect(frame.locator(".wrap")).toContainText("Multiple teams");
        await expect(frame.locator(".wrap")).toContainText("Field Station Lab");
        await expect(page.locator(".tk-capture-lesson-copy")).toContainText("Field Station Lab");
      } else {
        await expect(frame.locator(".wrap")).toContainText("Import endpoint");
      }
      await button("Finish").click();
      await expect(button("Practice again")).toBeVisible();
      await button("Reset").click();
      await expect(page.locator(".tk-capture-step-number")).toHaveText("1");
      await expect(ring).toBeVisible();
      assert.deepEqual(requests.filter(url => /^https?:/.test(url)), [url]);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => {
      const copy = await page.locator(".tk-capture-lesson-copy").boundingBox();
      const controls = await page.getByRole("button", { name: "Watch demonstration" }).boundingBox();
      return Boolean(copy && controls && copy.width >= 240 && controls.y >= copy.y + copy.height);
    }, { message: "Narrow layouts should keep instructions readable with controls below" }).toBe(true);
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});
