/** Translating a lesson in the built Capture Studio, and choosing a language in its offline player. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect } from "@playwright/test";
import { openCaptureStudio } from "./capture-studio-page.mjs";

const output = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), ".tmp-tourkit-capture-translation-test");

const PROCEDURE = `# Add a teammate
1. Open Users
2. Which role fits a new member?
   [ ] Administrator | Administrators can delete the site.
   [x] Editor
3. Invite the member`;

test("Capture Studio translates a lesson, and learners choose a language", { timeout: 90_000 }, async (t) => {
  const { browser, page, errors, download, button, screenOf } = await openCaptureStudio(t, output);
  await button("Write a lesson").click();
  await page.getByRole("textbox", { name: "Steps", exact: true }).fill(PROCEDURE);
  await button("Create lesson with 3 steps").click();
  await expect(page.getByRole("combobox", { name: "Preview and export in", exact: true })).toHaveCount(0);

  const dialog = page.getByRole("dialog", { name: "Translations" });
  const row = (text) => dialog.getByRole("textbox", { name: `French for ${text}`, exact: true });
  await button("Translations").click();
  await dialog.getByRole("combobox", { name: "Add a language", exact: true }).selectOption({ label: "French" });
  await expect(row("Next")).toHaveValue("Suivant");
  await row("Open Users").fill("Ouvrir Utilisateurs");
  await row("Which role fits a new member?").fill("Quel rôle convient ?");
  await expect(dialog).toContainText("Learners see the original where a translation is missing.");
  await row("{current} of {total}").fill("sur {total}");
  await expect(dialog).toContainText("Keep every {name} from the original.");
  await row("{current} of {total}").fill("{current} sur {total}");
  await expect(dialog).not.toContainText("Keep every {name}");

  // A translator's spreadsheet comes back filled in, as Excel would save it in French.
  const sheet = await download(() => button("Export CSV", dialog).click());
  const lines = (await readFile(sheet, "utf8")).split("\r\n");
  assert.ok(lines.some((line) => line.startsWith("Editor,,Step 2,")));
  await writeFile(sheet, "Original;Translation\r\nEditor;Rédacteur\r\nInvite the member;Inviter le membre\r\nNo longer here;Ancien\r\n");
  await dialog.getByLabel("Import translations", { exact: true }).setInputFiles(sheet);
  await expect(dialog.getByRole("status")).toContainText("2 translations imported. 1 no longer match a text and were left out.");
  await expect(row("Editor")).toHaveValue("Rédacteur");
  await button("Close dialog", dialog).click();

  // Editing the original asks for its translation again and offers the earlier one.
  await page.locator(".tk-capture-step-tile").first().click();
  await page.getByLabel("Step title", { exact: true }).fill("Open Users in the menu");
  await button("Translations").click();
  await expect(row("Open Users in the menu")).toHaveValue("");
  await expect(dialog).toContainText("The original was edited. Before, “Open Users” was “Ouvrir Utilisateurs”.");
  await button("Use this translation", dialog).click();
  await expect(row("Open Users in the menu")).toHaveValue("Ouvrir Utilisateurs");
  await button("Preview", dialog).click();
  await screenOf(page).getByRole("heading", { name: "Ouvrir Utilisateurs", exact: true }).waitFor();
  await button("Back to editing").click();
  await button("Undo").click();
  await button("Redo").click();

  const saved = await download(() => button("Save package").click());
  await page.getByLabel("Import capture package", { exact: true }).setInputFiles(saved);
  await expect(page.getByRole("combobox", { name: "Preview and export in", exact: true })).toHaveValue("fr");
  await button("More export options").click();
  const guide = await download(() => page.getByRole("menuitem", { name: "HTML reading guide", exact: true }).click());
  assert.match(await readFile(guide, "utf8"), /<html lang="fr"[\s\S]*Ouvrir Utilisateurs/);
  await button("More export options").click();
  const html = await download(() => page.getByRole("menuitem", { name: "Interactive HTML", exact: true }).click());

  // A French browser gets French; the learner can switch mid-lesson and keeps the step.
  const context = await browser.newContext({ locale: "fr-CA" });
  const learner = await context.newPage();
  learner.on("pageerror", (error) => errors.push(error.message));
  await learner.goto(pathToFileURL(html).href);
  await button("Suivant", learner).click();
  await screenOf(learner).getByRole("button", { name: "Administrator", exact: true }).click();
  await expect(screenOf(learner).getByRole("heading", { name: "Not quite: Administrator", exact: true })).toBeVisible();
  await button("Suivant", learner).click();
  const card = learner.locator(".tourkit-step-card");
  await expect(card).toHaveAttribute("lang", "fr");
  await learner.getByLabel("Langue", { exact: true }).selectOption("en");
  await screenOf(learner).getByRole("heading", { name: "Which role fits a new member?", exact: true }).waitFor();
  await expect(card).toContainText("2 of 3");
  await screenOf(learner).getByRole("button", { name: "Editor", exact: true }).click();
  await learner.getByLabel("Language", { exact: true }).selectOption("fr");
  await screenOf(learner).getByRole("heading", { name: "Inviter le membre", exact: true }).waitFor();
  await learner.goto(`${pathToFileURL(html).href}#lang=en`);
  await learner.reload();
  await expect(button("Next tutorial step", learner)).toBeVisible();
  assert.deepEqual(errors, []);
});
