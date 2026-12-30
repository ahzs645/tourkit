/** Writing, branching, scoring and reusing lessons in the built Capture Studio and its offline player. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { openCaptureStudio } from "./capture-studio-page.mjs";

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(kit, ".tmp-tourkit-capture-authoring-test");

const PROCEDURE = `To add a teammate:

1. Open {{product}}
2. Which role fits a new member?
   They write pages.
   [ ] Administrator | Administrators can delete the site.
   [x] Editor
   [ ] Subscriber
3. Invite the member
   Enter their address, then select Invite.`;

test("Capture Studio writes, branches, scores and reuses a lesson", { timeout: 90_000 }, async (t) => {
  const { browser, page, errors, download, button, screenOf } = await openCaptureStudio(t, output);
  const screen = screenOf(page);
  const node = (text) => page.locator(".tk-capture-path-step").filter({ hasText: text });
  const handleOf = (text) => page.locator(".react-flow__node").filter({ hasText: text }).locator(".tk-capture-path-out");
  /** Not on a path: beside the map, right of every step that is on one. */
  const loose = async (text) => (await node(text).boundingBox()).x > (await page.locator(".tk-capture-path-note").boundingBox()).x - 5;
  const order = () => page.locator(".tk-capture-step-tile-copy strong").allTextContents();

  // A pasted procedure becomes a lesson, and the text is kept as a set.
  await button("Write a lesson").click();
  let dialog = page.getByRole("dialog", { name: "Write a lesson" });
  await expect(button("Create lesson with", dialog)).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Steps", exact: true }).fill(PROCEDURE.replace("[x]", "[ ]"));
  await expect(dialog.getByRole("alert")).toContainText("needs exactly one right answer");
  await expect(button("Create lesson with 3 steps", dialog)).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Steps", exact: true }).fill(PROCEDURE);
  await dialog.getByRole("textbox", { name: "product", exact: true }).fill("WordPress");
  await dialog.getByRole("textbox", { name: "Save these steps as", exact: true }).fill("Add a teammate");
  await button("Save set", dialog).click();
  await button("Create lesson with 3 steps", dialog).click();
  await expect(page.getByLabel("Tutorial title", { exact: true })).toHaveValue("Add a teammate");
  assert.deepEqual(await order(), ["Open WordPress", "Which role fits a new member?", "Not quite: Administrator", "Invite the member"]);

  // The page follows its step while someone types, through one screen.
  await screen.getByRole("heading", { name: "Open WordPress", exact: true }).waitFor();
  await page.getByLabel("Step title", { exact: true }).fill("Open the WordPress dashboard");
  await screen.getByRole("heading", { name: "Open the WordPress dashboard", exact: true }).waitFor();
  await expect(page.getByLabel("Step title", { exact: true })).toBeFocused();

  // Path map: select by keyboard, connect by dragging, and read what is wrong.
  await button("Path map").click();
  await expect(page.getByText("Every step can be reached, and every path can finish.", { exact: true })).toBeVisible();
  await node("Which role").focus();
  await page.keyboard.press("Enter");
  await expect(node("Which role")).toHaveAttribute("aria-current", "step");
  await expect(node("Which role")).toBeFocused();
  await page.getByLabel("Answer 3 goes to", { exact: true }).selectOption({ label: "New feedback step…" });
  await expect(page.getByLabel("Step title", { exact: true })).toHaveValue("Not quite: Subscriber");
  await expect(page.getByLabel("Step title", { exact: true })).toBeFocused();
  await expect(node("Not quite: Subscriber")).toContainText("Back to 2");
  await expect(page.locator(".tk-capture-path-count")).toHaveText("5 steps · 1 question · 1 finish");
  await expect(page.locator(".react-flow__edge.is-loop")).toHaveCount(2);
  await expect(page.locator(".tk-capture-path-label.is-right")).toHaveText("Editor");
  const drag = async (from, to) => {
    const handle = await handleOf(from).boundingBox();
    const target = await node(to).boundingBox();
    await page.mouse.move(handle.x + 8, handle.y + 8);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 5 });
    await page.mouse.up();
  };
  await drag("Which role", "Not quite: Administrator");
  await page.getByRole("menuitem", { name: "Editor", exact: true }).click();
  await expect(page.locator(".tk-capture-path-check")).toContainText("Which role fits a new member? never leads to the end of the lesson.");
  await expect.poll(() => loose("Invite the member")).toBe(true);
  await button("Undo").click();
  await expect(page.getByText("Every step can be reached, and every path can finish.", { exact: true })).toBeVisible();
  await drag("Open the WordPress dashboard", "Invite the member");
  await expect(page.locator(".tk-capture-status")).toContainText("Path changed.");
  await expect.poll(() => loose("Which role")).toBe(true);
  await button("Undo").click();

  // Arrow keys follow the lesson; a held drag scrolls to steps that are out of view.
  await node("Open the WordPress dashboard").focus();
  await page.keyboard.press("ArrowDown");
  await expect(node("Which role")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".tk-capture-path-step:focus")).toContainText("Not quite:");
  assert.equal(await page.locator('.tk-capture-path-step[tabindex="0"]').count(), 1);
  await page.setViewportSize({ width: 1440, height: 640 });
  const pane = page.locator(".tk-capture-path-canvas");
  await button("Path map").click();
  for (let zoom = 0; zoom < 3; zoom++) await button("Larger").click();
  await node("Open the WordPress dashboard").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await expect(node("Open the WordPress dashboard")).toBeInViewport({ ratio: 1 });
  await expect(node("Invite the member")).not.toBeInViewport({ ratio: 1 });
  const start = await handleOf("Open the WordPress").boundingBox();
  const box = await pane.boundingBox();
  await page.mouse.move(start.x + 8, start.y + 8);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, box.y + box.height - 10, { steps: 4 });
  await expect(node("Invite the member")).toBeInViewport({ ratio: 1 });
  const end = await node("Invite the member").boundingBox();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator(".tk-capture-status")).toContainText("Path changed.");
  await button("Undo").click();
  await page.setViewportSize({ width: 1440, height: 1000 });

  // The same set used again, with its own identities.
  await node("Invite the member").click();
  await button("Add step").click();
  await page.getByRole("menuitem", { name: "From text or a saved set…", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Add steps from text" });
  await dialog.getByRole("button", { name: "Saved steps", exact: true }).click();
  await page.getByRole("option", { name: "Add a teammate" }).click();
  await dialog.getByRole("textbox", { name: "product", exact: true }).fill("the test site");
  await button("Add 3 steps", dialog).click();
  await expect(page.locator(".tk-capture-step-tile")).toHaveCount(9);
  await button("Fit").click();
  for (const title of ["Open the WordPress dashboard", "Open the test site"]) await expect(node(title)).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByText("Every step can be reached, and every path can finish.", { exact: true })).toBeVisible();
  await button("Undo").click();
  await expect(page.locator(".tk-capture-step-tile")).toHaveCount(5);

  const saved = await download(() => button("Save package").click());
  await page.getByLabel("Import capture package", { exact: true }).setInputFiles(saved);
  await page.locator(".tk-capture-status").filter({ hasText: "Opened 5 captured steps." }).waitFor();
  await button("More export options").click();
  const html = await download(() => page.getByRole("menuitem", { name: "Interactive HTML", exact: true }).click());

  // The learner's page: no hint, a wrong answer, its feedback, then the score.
  for (const phone of [false, true]) {
    const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1200, height: 900 }, hasTouch: phone, offline: true });
    const viewer = await context.newPage();
    viewer.on("pageerror", (error) => errors.push(error.message));
    await viewer.goto(new URL(`file://${html}`).href);
    const asked = screenOf(viewer);
    const card = viewer.locator(".tourkit-step-card");
    const ring = viewer.locator(".tk-capture-target-ring");
    await asked.getByRole("heading", { name: "Open the WordPress dashboard", exact: true }).waitFor();
    if (phone) {
      const heading = await asked.getByRole("heading").boundingBox();
      assert.ok(heading.height >= 24, "Written text keeps its size on a phone.");
      assert.ok(await viewer.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Nothing runs off the side.");
    }
    await button("Next tutorial step", card).click();
    await expect(card).toContainText("2 of 3");
    await expect(card).toContainText("Choose an answer on the page.");
    await expect(button("Next tutorial step", card)).toHaveCount(0);
    await viewer.waitForTimeout(400);
    await expect(ring).toHaveCount(0);
    if (phone) {
      // Asking for help shows the answer and is not a right first try.
      await button("Show me", card).click();
      await expect(ring).toHaveCount(1);
      await button("Next tutorial step", card).click();
    } else {
      await asked.getByRole("button", { name: "Administrator", exact: true }).click();
      await asked.getByRole("heading", { name: "Not quite: Administrator", exact: true }).waitFor();
      await expect(card).toContainText("2 of 3");
      await button("Next tutorial step", card).click();
      await asked.getByRole("button", { name: "Editor", exact: true }).click();
    }
    await button("Finish tutorial", card).click();
    await expect(viewer.getByTestId("tutorial-score")).toHaveText("0 of 1 right on the first try");
    await button("Practice again", viewer).click();
    await button("Next tutorial step", card).click();
    await asked.getByRole("button", { name: "Editor", exact: true }).click();
    await button("Finish tutorial", card).click();
    await expect(viewer.getByTestId("tutorial-score")).toHaveText("1 of 1 right on the first try");
    await context.close();
  }

  // A recorded step can be scored too: the ring and Next give way to the learner.
  await page.goto(page.url());
  await button("Try a sample").click();
  const score = page.getByRole("checkbox", { name: "Score the first try, without a highlight", exact: true });
  await screen.getByRole("button", { name: "New project", exact: true }).waitFor();
  await score.check();
  await button("Preview").click();
  const card = page.locator(".tourkit-step-card");
  await screen.getByRole("button", { name: "New project", exact: true }).waitFor();
  await button("Show me", card).waitFor();
  await screen.getByRole("button", { name: "New project", exact: true }).click();
  await expect(card).toContainText("Make it yours");
  await expect(button("Next tutorial step", card)).toBeVisible();
  assert.deepEqual(errors, []);
});
