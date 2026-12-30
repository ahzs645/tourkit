/** Making a video interactive in the built Capture Studio, and learning from it offline. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect } from "@playwright/test";
import { openCaptureStudio } from "./capture-studio-page.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, ".tmp-tourkit-capture-video-test");
/** Six seconds of a test pattern with sound. */
const clip = path.join(root, "testing/fixtures/clip.webm");
const captions = "WEBVTT\n\n00:00.000 --> 00:02.000\nOpen the Users screen.\n\n00:02.000 --> 00:04.000\nChoose a role.\n";

test("Capture Studio makes a video interactive, and learners answer it", { timeout: 90_000 }, async (t) => {
  const { browser, page, errors, download, button, screenOf } = await openCaptureStudio(t, output);
  await button("Start from a video").click();
  const dialog = page.getByRole("dialog", { name: "Make a lesson from a video" });
  await dialog.getByLabel("Video file", { exact: true }).setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("no") });
  await expect(dialog.getByRole("alert")).toContainText("Choose an MP4 or WebM video.");
  await dialog.getByLabel("Video file", { exact: true }).setInputFiles(clip);
  await button("Add captions", dialog).waitFor();
  await dialog.getByLabel("Caption file", { exact: true }).setInputFiles({ name: "clip.vtt", mimeType: "text/vtt", buffer: Buffer.from(captions) });
  // A line of the transcript goes to its end, where the question about it belongs.
  await dialog.getByRole("button", { name: /Open the Users screen/ }).click();
  await dialog.getByRole("button", { name: "Ask a question at 0:02", exact: true }).click();
  await page.keyboard.type("Which screen was opened?");
  await dialog.getByRole("button", { name: /Choose a role/ }).click();
  await dialog.getByRole("button", { name: "Show a note at 0:04", exact: true }).click();
  await page.keyboard.type("Roles can change later");
  await button("Add video with 2 stops", dialog).click();

  await page.getByLabel("Answer 1", { exact: true }).fill("Users");
  await page.getByLabel("Answer 2", { exact: true }).fill("Pages");
  await page.getByRole("combobox", { name: "Answer 2 goes to", exact: true }).selectOption({ label: "New feedback step…" });
  await expect(page.getByLabel("Step title", { exact: true })).toHaveValue("Not quite: Pages");
  await button("Use clip.webm").click();
  await page.getByLabel("To", { exact: true }).fill("0:01");
  await page.keyboard.press("Enter");
  await expect(page.locator(".tk-capture-step-tile")).toContainText([/0:00–0:02/, /0:00–0:01/, /0:02–0:04/, /0:04–0:06/]);

  await button("Preview").click();
  await expect(page.locator(".tk-clip-caption")).toHaveText("Open the Users screen.");
  await button("Edit").click();
  const file = await download(async () => {
    await page.getByLabel("More export options").click();
    await page.getByRole("menuitem", { name: "Interactive HTML" }).click();
  });

  const context = await browser.newContext({ offline: true });
  const player = await context.newPage();
  player.on("pageerror", (error) => errors.push(error.message));
  await player.goto(pathToFileURL(file).href);
  const card = player.locator(".tourkit-step-card");
  const at = () => player.locator("video").evaluate((video) => video.currentTime);
  // The browser may hold back sound until the learner presses Play.
  await player.waitForFunction(() => document.querySelector("video")?.readyState >= 2);
  if (await player.locator("video").evaluate((video) => video.paused)) await button("Play", player).click();
  await expect(card).toHaveCount(0);
  await expect(card).toContainText("Which screen was opened?");
  await expect(card).not.toContainText("not present");

  await button("Watch the clip again", card).click();
  await expect.poll(at).toBeLessThan(1.5);
  await button("Skip to the step", player).click();
  await screenOf(player).getByRole("button", { name: "Pages" }).click();
  // The part that explains the answer, and then the explanation.
  await expect(player.locator("video")).toBeVisible();
  await expect(card).toContainText("Not quite: Pages");
  await button("Next tutorial step", card).click();
  await expect(player.locator("video")).toHaveCount(0);
  await screenOf(player).getByRole("button", { name: "Users" }).click();
  await expect.poll(at).toBeGreaterThan(1.9);
  await button("Skip to the step", player).click();
  await expect(card).toContainText("Roles can change later");
  await button("Next tutorial step", card).click();
  await button("Skip to the step", player).click();
  await button("Finish tutorial", card).click();
  await expect(card).toContainText("0 of 1 right on the first try");
  await button("Practice again", card).click();
  await expect(player.locator("video")).toBeVisible();

  assert.deepEqual(errors, []);
});
