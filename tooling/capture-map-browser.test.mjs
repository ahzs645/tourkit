/** Building on the path map, previewing one path, and learners' results shown on it. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { openCaptureStudio } from "./capture-studio-page.mjs";

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(kit, ".tmp-tourkit-capture-map-test");
const shots = process.env.TOURKIT_TEST_SHOTS;

test("The path map adds steps, previews from a step and shows learners' results", { timeout: 90_000 }, async (t) => {
  const { browser, page, errors, download, button, screenOf } = await openCaptureStudio(t, output);
  const screen = screenOf(page);
  const node = (text) => page.locator(".react-flow__node").filter({ hasText: text });
  const title = page.getByLabel("Step title", { exact: true });
  const fine = page.getByText("Every step can be reached, and every path can finish.", { exact: true });
  const menu = (name) => page.getByRole("menuitem", { name, exact: true });
  const leads = (text) => node(text).locator(".tk-capture-visually-hidden");
  const shot = async (name) => { if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  /** Drags the circle under a step to a point, or to the middle of another step. */
  const drag = async (from, to) => {
    const handle = await node(from).locator(".tk-capture-path-out").boundingBox();
    const box = typeof to === "string" ? await node(to).boundingBox() : { ...to, width: 0, height: 0 };
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
  };
  const emptySpot = async () => {
    const box = await page.locator(".tk-capture-path-canvas").boundingBox();
    return { x: box.x + box.width - 40, y: box.y + box.height / 2 };
  };

  await button("Write a lesson").click();
  const written = page.getByRole("dialog", { name: "Write a lesson" });
  await written.getByRole("textbox", { name: "Steps", exact: true }).fill("Set up a project\n\n1. Before you start\n2. Which plan fits?\n   [x] Team\n   [ ] Personal | Personal plans cannot be shared.\n   [ ] Trial\n3. Well done");
  await button("Create lesson with 3 steps", written).click();
  await button("Path map").click();
  await expect(fine).toBeVisible();

  // The plus on a line puts a step there, ready to be named.
  await button("Add a step between 1 and 2").click();
  await menu("Text step").click();
  await expect(title).toBeFocused();
  await page.keyboard.type("Open the plans page");
  await expect(leads("Before you start")).toHaveText("Leads to step 2.");
  await expect(leads("Open the plans page")).toHaveText("Leads to step 3.");
  await expect(fine).toBeVisible();

  // On a wrong answer it can be feedback, and the right answer still goes where it went.
  await button("Add a step between 3 and 4").click();
  await expect(menu("Feedback on this answer")).toBeVisible();
  await page.keyboard.press("Escape");
  await button("Add a step between 3 and 5").click();
  await expect(menu("Feedback on this answer")).toHaveCount(0);
  await page.keyboard.press("Escape");

  // A line dropped on an empty spot makes the step it leads to.
  await drag("Which plan fits?", await emptySpot());
  await menu("Trial").click();
  await menu("Feedback on this answer").click();
  await expect(title).toHaveValue("Not quite");
  await title.fill("Trials end after a week");
  await expect(leads("Which plan fits?")).toContainText("Trial leads to step 5.");
  await expect(leads("Which plan fits?")).toContainText("Team leads to step 6.");
  await expect(node("Trials end after a week")).toContainText("Back to 3");
  await expect(fine).toBeVisible();
  await drag("Well done", await emptySpot());
  await menu("Text step").click();
  await title.fill("What comes next");
  await expect(node("What comes next")).toContainText("Finish");
  await expect(node("Well done")).not.toContainText("Finish");

  // A question can be given another answer by dragging, which is then named.
  await drag("Which plan fits?", "Well done");
  await menu("New answer").click();
  await expect(page.getByLabel("Answer 4", { exact: true })).toBeFocused();
  await page.keyboard.type("Business");
  await expect(leads("Which plan fits?")).toContainText("Business leads to step 6.");
  // A drop that does nothing leaves no menu behind, and one undo takes a step back out.
  await drag("Before you start", "Before you start");
  await expect(page.getByRole("menu")).toHaveCount(0);
  assert.equal(await page.locator(".tk-capture-step-tile").count(), 7);
  await button("Add a step between 1 and 2").click();
  await menu("Question").click();
  await expect(page.locator(".tk-capture-step-tile")).toHaveCount(8);
  await button("Undo").click();
  await expect(page.locator(".tk-capture-step-tile")).toHaveCount(7);
  await button("Redo").click();
  await expect(title).toBeVisible();
  await node("New question").click();
  await button("Delete step").click();
  await expect(page.locator(".tk-capture-step-tile")).toHaveCount(7);
  await expect(fine).toBeVisible();
  await button("Fit").click();
  await shot("map-build");

  // Preview from a step, again from there, and from the beginning.
  await node("Trials end after a week").hover();
  await button("Preview from step 5").click();
  await screen.getByRole("heading", { name: "Trials end after a week", exact: true }).waitFor();
  const card = page.locator(".tourkit-step-card");
  await button("Next tutorial step", card).click();
  await screen.getByRole("heading", { name: "Which plan fits?", exact: true }).waitFor();
  await shot("map-preview");
  await button("Play again").click();
  await screen.getByRole("heading", { name: "Trials end after a week", exact: true }).waitFor();
  await page.getByRole("group", { name: "Start at" }).getByText("Beginning", { exact: true }).click();
  await screen.getByRole("heading", { name: "Before you start", exact: true }).waitFor();
  await button("Back to editing").click();
  await expect(node("Trials end after a week").locator(".tk-capture-path-step")).toHaveAttribute("aria-current", "step");

  // Learners are offered a file only when the author asks for it.
  const exported = async () => {
    await button("More export options").click();
    return download(() => menu("Interactive HTML").click());
  };
  assert.doesNotMatch(await readFile(await exported(), "utf8"), /"resultsFile":true/);
  await button("Learner results…").click();
  const dialog = page.getByRole("dialog", { name: "Learner results" });
  await dialog.getByRole("checkbox", { name: "Let learners save a results file when they finish", exact: true }).check();
  await shot("map-results-dialog");
  await page.keyboard.press("Escape");
  const html = await exported();

  const files = [];
  const learn = async (name, answers) => {
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, offline: true, acceptDownloads: true });
    const viewer = await context.newPage();
    viewer.on("pageerror", (error) => errors.push(error.message));
    await viewer.goto(new URL(`file://${html}`).href);
    const asked = screenOf(viewer), step = viewer.locator(".tourkit-step-card");
    await asked.getByRole("heading", { name: "Before you start", exact: true }).waitFor();
    await button("Next tutorial step", step).click();
    await asked.getByRole("heading", { name: "Open the plans page", exact: true }).waitFor();
    await button("Next tutorial step", step).click();
    for (const answer of answers) {
      await asked.getByRole("button", { name: answer, exact: true }).click();
      if (answer !== "Team") await button("Next tutorial step", step).click();
    }
    await asked.getByRole("heading", { name: "Well done", exact: true }).waitFor();
    await button("Next tutorial step", step).click();
    await button("Finish tutorial", step).click();
    const saved = viewer.waitForEvent("download");
    if (shots && name === "a") await viewer.screenshot({ path: path.join(shots, "map-learner.png") });
    await button("Save my results", viewer).click();
    const file = path.join(output, `${name}.json`);
    await (await saved).saveAs(file);
    files.push(file);
    await context.close();
  };
  await Promise.all([learn("a", ["Trial", "Personal", "Team"]), learn("b", ["Trial", "Team"]), learn("c", ["Team"])]);
  const record = JSON.parse(await readFile(path.join(output, "a.json"), "utf8"));
  assert.deepEqual(Object.keys(record.runs[0]).sort(), ["at", "captureId", "finished", "id", "moves", "revision"], "A results file holds no more than it says.");

  // One learner gave up at the feedback; the host would have reported that. Another file is from a different lesson.
  const left = structuredClone(record.runs[0]);
  Object.assign(left, { id: "left", finished: false, moves: left.moves.slice(0, 3), at: left.moves[2].to });
  const more = path.join(output, "more.json"), notes = path.join(output, "notes.json");
  await writeFile(more, JSON.stringify({ ...record, runs: [left, { ...left, id: "other", captureId: "another-lesson" }] }));
  await writeFile(notes, "{}");
  await button("Learner results…").click();
  const chooser = dialog.getByLabel("Results files", { exact: true });
  await chooser.setInputFiles([notes]);
  await expect(dialog.getByRole("alert")).toContainText("notes.json: This is not a results file");
  await chooser.setInputFiles([...files, more]);
  await expect(dialog.getByRole("status")).toHaveText("4 runs added. 1 run left out: they are from another lesson.");
  // The same file twice counts once.
  await chooser.setInputFiles(files);
  await expect(dialog).toContainText("The path map shows 4 runs.");
  await page.keyboard.press("Escape");

  const strip = page.locator(".tk-capture-path-results");
  await expect(strip).toContainText("4 runs · 3 finished");
  await expect(strip).toContainText("Hardest: Which plan fits?");
  await expect(node("Which plan fits?")).toContainText("25% first try");
  const label = (text) => page.locator(".tk-capture-path-label").filter({ hasText: text });
  const named = async (text) => (await label(text).first().textContent()).trim();
  assert.match(await named("Personal"), /1$/);
  assert.match(await named("Team / Business"), /3$/);
  await button("Hardest: Which plan fits?").click();
  const answers = page.locator(".tk-capture-answers li");
  await expect(answers.nth(2)).toContainText("Chosen in 3 of 4 runs");
  await expect(answers.nth(3)).toContainText("Chosen in 0 of 4 runs");
  await shot("map-results");

  // They stay in this browser and out of the package.
  await expect(page.locator(".tk-capture-status")).toContainText("Saved in this browser");
  const saved = await download(() => button("Save package").click());
  assert.ok(!(await readFile(saved)).includes("chosen"));
  await page.reload();
  await button("Resume saved edits").click();
  await button("Path map").click();
  await expect(strip).toContainText("4 runs · 3 finished");
  await page.getByLabel("Step title", { exact: true }).waitFor();
  await button("Learner results…").click();
  await button("Remove added results", dialog).click();
  await expect(dialog).toContainText("No results yet.");
  assert.deepEqual(errors, []);
});
