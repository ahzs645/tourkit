import { describe, expect, it } from "vitest";
import { browserCaptureInteractiveHtml } from "../browser-capture-export/interactive";
import { captureReadingHtml, exportCaptureReadingGuide } from "../browser-capture-studio/reading-export";
import { parseOutline } from "../shared/outline";
import { browserCaptureLesson } from "./lesson";
import { questionAnswers, createWrittenLesson } from "./scene";
import { captureLanguages, capturePlayerWords, captureStrings, captureTexts, preferredCaptureLanguage, translateBrowserCapture } from "./translation";
import type { BrowserCapturePackage } from "./types";
import { parseBrowserCapture } from "./validation";

const base = createWrittenLesson(parseOutline(`# Roles
1. Open Users
2. Which role?
   They write pages.
   [ ] Administrator | Administrators can delete the site.
   [x] Editor`));
const lesson: BrowserCapturePackage = { ...base, translations: [{ language: "fr", strings: {
  Roles: "Rôles", "Which role?": "Quel rôle ?", Editor: "Rédacteur", Next: "Suivant", "Not quite. Try again.": "Réessayez.",
} }, { language: "ar", strings: { "Open Users": "افتح المستخدمين" } }] };
const drawn = (capture: BrowserCapturePackage, index: number) => JSON.stringify(capture.events[capture.steps[index]!.snapshotIndex!]!.data);

describe("a lesson in several languages", () => {
  it("lists the lesson's words and the player's, but nothing recorded", () => {
    const texts = captureTexts(base).map(({ text }) => text);
    expect(texts).toEqual(expect.arrayContaining(["Roles", "Open Users", "They write pages.", "Administrator", "Administrators can delete the site.", "Next", "Show me", "Not quite. Try again."]));
    expect(texts).not.toContain("View recorded screenshot");
    expect(captureTexts({ ...base, steps: base.steps.map((step, index) => index ? { ...step, disabled: true } : step) }).map(({ text }) => text)).not.toContain("Which role?");
  });

  it("redraws written screens and keeps the lesson's structure", () => {
    const french = translateBrowserCapture(lesson, "fr");
    expect(french).toMatchObject({ title: "Rôles", language: "fr" });
    expect(french.translations).toBeUndefined();
    expect(drawn(french, 1)).toContain("Quel rôle ?");
    expect(drawn(french, 1)).toContain('"lang":"fr","dir":"ltr"');
    expect(drawn(french, 0)).toContain("Open Users");
    expect(questionAnswers(french.steps[1]!).map(({ label, right }) => [label, right])).toEqual([["Administrator", false], ["Rédacteur", true]]);
    expect(french.steps[1]!.target!.label).toBe("Rédacteur");
    expect(browserCaptureLesson(french).revision).toBe(browserCaptureLesson(lesson).revision);
    expect(parseBrowserCapture(french)).toEqual(french);
    expect(drawn(translateBrowserCapture(lesson, "ar"), 0)).toContain('"dir":"rtl"');
    expect(translateBrowserCapture(lesson, "en")).toBe(lesson);
    expect(drawn(lesson, 1)).toContain("Which role?");
  });

  it("offers its languages and the player's words in each", () => {
    expect(captureLanguages(lesson)).toEqual(["en", "fr", "ar"]);
    expect(preferredCaptureLanguage(lesson, ["fr-CA", "en"])).toBe("fr");
    expect(preferredCaptureLanguage(lesson, ["ja"])).toBe("en");
    const { labels, say } = capturePlayerWords(captureStrings(lesson, "fr"));
    expect([labels.next, labels.previous, say("Not quite. Try again.")]).toEqual(["Suivant", "Back", "Réessayez."]);
  });

  it("travels with the package and its exports", () => {
    expect(parseBrowserCapture(JSON.parse(JSON.stringify(lesson)))).toEqual(lesson);
    const runtime = { version: 1 as const, javascript: "void 0", css: "" };
    expect(browserCaptureInteractiveHtml(lesson, runtime)).toContain("Rédacteur");
    expect(captureReadingHtml(translateBrowserCapture(lesson, "fr"))).toMatch(/<html lang="fr"[^>]*>[\s\S]*Quel rôle/);
  });

  it("does not export a PDF with letters missing", async () => {
    await expect(exportCaptureReadingGuide(translateBrowserCapture(lesson, "ar"), "pdf")).rejects.toThrow(/cannot show Arabic yet/);
    expect((await exportCaptureReadingGuide(translateBrowserCapture(lesson, "fr"), "pdf")).size).toBeGreaterThan(1_000);
  });

  it("refuses what it could not play", () => {
    const bad = (patch: Partial<BrowserCapturePackage>) => () => parseBrowserCapture({ ...lesson, ...patch });
    expect(bad({ language: "fr" })).toThrow(/Duplicate language/);
    expect(bad({ translations: [{ language: "not a tag", strings: {} }] })).toThrow(/language tag/);
    expect(bad({ translations: [{ language: "fr", strings: {}, note: "x" } as never] })).toThrow();
  });
});
