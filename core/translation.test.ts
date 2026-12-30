import { describe, expect, it } from "vitest";
import { tutorialLessonRevision } from "./lesson-revision";
import { parseTutorialManifest } from "./schema";
import { matchLanguage, parseTranslationCsv, placeholdersKept, reviewTranslation, textDirection, translateTutorial, translationCsv, tutorialTexts } from "./translation";

const manifest = parseTutorialManifest({
  schemaVersion: 1, id: "orders", title: "Orders", launch: { fixture: "empty" },
  setup: { kind: "task", goal: "Create an order.", audience: ["Clerks"], access: [], startingScreen: "Home", sources: [], limitations: ["Practice data."] },
  chapters: [{ id: "a", title: "Create", steps: [
    { id: "open", action: { id: "order.open", args: { label: "Create" } }, check: { description: "The form is open", all: [{ path: "form.open", equals: "Create" }] }, overlay: { title: "Create", body: "Select Create." } },
    { id: "save", action: { id: "order.save" }, overlay: { title: "Save", body: "Select Create." }, highlights: [{ id: "h", label: "Save", target: { kind: "element", anchor: "save" } }],
      reference: { decision: { title: "Which type?", columns: ["Type", "When", "Then"], rows: [["Rush", "Today", "Call"]] }, faq: [{ question: "Why?", answer: "Because." }] } },
  ] }],
});

describe("translations", () => {
  it("lists each learner-facing text once, with the steps that show it", () => {
    const texts = tutorialTexts(manifest);
    expect(texts.find(({ text }) => text === "Select Create.")?.stepIds).toEqual(["open", "save"]);
    expect(texts.map(({ text }) => text)).toEqual(expect.arrayContaining(["Orders", "Clerks", "Practice data.", "The form is open", "Which type?", "Rush", "Call", "Because."]));
    expect(texts.map(({ text }) => text)).not.toContain("order.open");
    expect(new Set(texts.map(({ text }) => text)).size).toBe(texts.length);
  });

  it("translates what is read and leaves what the lesson runs on", () => {
    const french = translateTutorial(manifest, { Create: "Créer", "Select Create.": "Sélectionnez Créer.", Rush: "Urgent", constructor: "x" });
    const [open, save] = french.chapters[0]!.steps;
    expect(french.chapters[0]!.title).toBe("Créer");
    expect(open!.overlay).toMatchObject({ title: "Créer", body: "Sélectionnez Créer." });
    expect(open!.action).toEqual(manifest.chapters[0]!.steps[0]!.action);
    expect(open!.check!.all).toEqual(manifest.chapters[0]!.steps[0]!.check!.all);
    expect(save!.overlay.title).toBe("Save");
    expect(save!.reference!.decision!.rows[0]![0]).toBe("Urgent");
    expect(tutorialLessonRevision(french)).toBe(tutorialLessonRevision(manifest));
    expect(parseTutorialManifest(french)).toEqual(french);
    expect(translateTutorial(manifest, {})).toEqual(manifest);
  });

  it("tells an edited original from a new one", () => {
    const texts = [{ text: "Select Save changes to finish the order.", stepIds: ["a"] }, { text: "Print the label.", stepIds: ["b"] }, { text: "Open", stepIds: [] }];
    const review = reviewTranslation(texts, { Open: "Ouvrir", "Select Save to finish the order.": "Sélectionnez Enregistrer.", "Old text": "Ancien", Empty: "" });
    expect(review.rows.map(({ status }) => status)).toEqual(["changed", "missing", "translated"]);
    expect(review.rows[0]!.earlier).toEqual({ text: "Select Save to finish the order.", translation: "Sélectionnez Enregistrer." });
    expect(review.unused).toEqual(["Select Save to finish the order.", "Old text"]);
  });

  it("round-trips through a spreadsheet", () => {
    const strings = { 'Say "hi", then\nstop': "Dites « salut »", "=SUM(A1)": "=SOMME(A1)", "'-quoted": "'-cité", "'plain'": "'simple'", "- item": "- point" };
    const texts = [...Object.keys(strings).map((text) => ({ text, stepIds: ["s1", "s2"] })), { text: "Later", stepIds: [] }];
    const csv = translationCsv(reviewTranslation(texts, strings).rows);
    expect(csv).toContain("'=SUM(A1),'=SOMME(A1),s1 s2");
    expect(parseTranslationCsv(csv)).toEqual(strings);
    expect(parseTranslationCsv("Original;Translation\r\nOpen;Ouvrir; \r\nSave;\r\n")).toEqual({ Open: "Ouvrir" });
    expect(() => parseTranslationCsv("a,b\nOpen,Ouvrir")).toThrow(/Original and Translation/);
    expect(() => parseTranslationCsv('Original,Translation\n"Open')).toThrow(/quoted cell/);
  });

  it("picks a language, its direction, and notices lost placeholders", () => {
    expect(matchLanguage(["en", "fr", "pt-BR"], ["de", "fr-CA", "en"])).toBe("fr");
    expect(matchLanguage(["en", "pt", "pt-BR"], ["pt-br"])).toBe("pt-BR");
    expect(matchLanguage(["en"], ["ja"])).toBeUndefined();
    expect([textDirection("ar-EG"), textDirection("fr"), textDirection(undefined)]).toEqual(["rtl", "ltr", "ltr"]);
    expect(placeholdersKept("{correct} of {total}", "{total}, dont {correct}")).toBe(true);
    expect(placeholdersKept("Hello {{name}}", "Bonjour")).toBe(false);
  });

  it("reviews a large catalogue without comparing every pair", () => {
    const texts = Array.from({ length: 20_000 }, (_, index) => ({ text: `Select the row ${index} in the table of group ${index % 97}`, stepIds: [] }));
    const strings = Object.fromEntries(texts.map(({ text }) => [text.replace("Select", "Click"), "x"]));
    const start = performance.now();
    const review = reviewTranslation(texts, strings);
    expect(review.rows.every((row) => row.status === "changed")).toBe(true);
    expect(performance.now() - start).toBeLessThan(5_000);
  });
});
