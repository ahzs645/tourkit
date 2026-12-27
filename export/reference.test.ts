import { tutorialHtml } from "./html";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { TutorialStepReferenceSchema, isTutorialReferenceLink } from "../core/schema";
import { createTutorialRecordingDraft, insertDraftStep, tutorialManifestToRecordingDraft, tutorialRecordingDraftToManifest } from "../recording/draft";
import { serializeTutorialRecordingDraft, deserializeTutorialRecordingDraft } from "../recording/serialization";
import { tutorialDocument } from "./document";
import { tutorialReadingHtml, tutorialMarkdown, tutorialWord, tutorialPowerPoint } from "./guides";

const ref = {
  decision: { title: "Review status", columns: ["Choice", "Effect", "Check"], rows: [["Hold", "Pause", "Saved"]] },
  faq: [{ question: "What if <busy>?", answer: "Try again." }],
  troubleshooting: [{ question: "No record?", answer: "Inspect the filter." }],
  related: [{ title: "Next guide", href: "/learn#next" }],
};
const sample = () => {
  const draft = insertDraftStep(createTutorialRecordingDraft({ title: "Review" }), null);
  Object.assign(draft.steps[0], { title: "Check", instruction: "Select the row.", completion: "continue",
    reference: TutorialStepReferenceSchema.parse(ref),
    highlights: [{ id: "f", target: { kind: "element", anchor: "field.id" }, label: "Row", number: 3, style: "both", arrowFrom: "left" }] });
  return draft;
};

it("preserves all reference content through Studio file, manifest and guide conversions", async () => {
  const copy = await deserializeTutorialRecordingDraft(await serializeTutorialRecordingDraft(sample()));
  const manifest = tutorialRecordingDraftToManifest(copy);
  const step = tutorialManifestToRecordingDraft(manifest).steps[0];
  expect(step.reference).toEqual(ref);
  expect(step.highlights?.[0].number).toBe(3);
  const reading = tutorialDocument({ manifest }).chapters[0].steps[0];
  expect(reading.reference).toEqual(ref);
  expect(reading.highlights).toEqual([{ number: 3, label: "Row" }]);
  expect(JSON.stringify(reading)).not.toContain("field.id");
});

it("rejects incomplete tables and non-web or ambiguous link targets", () => {
  for (const href of ["javascript:x", "file:///secret", "//example.org", "/\\example", "/\t/example", "https://me:pwd@example.org"]) {
    expect(isTutorialReferenceLink(href), href).toBe(false);
  }
  expect(isTutorialReferenceLink("https://example.org/lesson")).toBe(true);
  expect(TutorialStepReferenceSchema.safeParse({ decision: { ...ref.decision, rows: [["one"]] } }).success).toBe(false);
});

it("renders accessible HTML, editable tables and expanded static instructions", async () => {
  const doc = tutorialDocument({ draft: sample() });
  const html = tutorialReadingHtml(doc);
  expect(html).toContain("<table");
  expect(html).toContain("<summary>What if &lt;busy&gt;?</summary>");
  expect(html).toContain("3. Row");
  expect(html).toContain('href="/learn#next"');
  expect(html).not.toContain("<script");
  const course = tutorialHtml(doc, true);
  expect(course).toContain("<summary>No record?</summary>");
  expect(course).toContain("<table");
  const md = tutorialMarkdown(doc);
  expect(md).toContain("| Hold | Pause | Saved |");
  expect(md).toContain("[Next guide](/learn#next)");
  const archive = await JSZip.loadAsync(await (await tutorialWord(doc)).arrayBuffer());
  const xml = await archive.file("word/document.xml")!.async("string");
  expect(xml).toContain("<w:tbl>");
  expect(xml).toContain("Inspect the filter.");
  expect(xml).toContain("No record?");
  const slides = await JSZip.loadAsync(await (await tutorialPowerPoint(doc)).arrayBuffer());
  const text = await Promise.all(slides.file(/ppt\/slides\/slide\d+\.xml/).map(file => file.async("string")));
  expect(text.join("")).toContain("<a:tbl>");
  expect(text.join("")).toContain("Try again.");
});
