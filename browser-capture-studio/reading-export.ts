import { questionAnswers } from "../browser-capture/scene";
import type { BrowserCapturePackage, BrowserCaptureStep } from "../browser-capture/types";
import { publishedScreenshot } from "../core/screenshot";
import type { TutorialDocument } from "../export/document";
import { tutorialMarkdown, tutorialReadingHtml, tutorialWord } from "../export/guides";

/** A printed question shows its answers, and which one is right. */
function readingText(step: BrowserCaptureStep): string {
  const answers = questionAnswers(step).map(({ label, right }) => `${right ? "✓" : "✗"} ${label}`);
  return [step.instruction, ...answers].filter(Boolean).join("\n");
}

function captureDocument(capture: BrowserCapturePackage): TutorialDocument {
  const steps = capture.steps.filter(step => !step.disabled && step.scene?.kind !== "feedback").map((step, index) => ({
    number: index + 1, title: step.title, instruction: readingText(step),
    screenshot: step.screenshot ? publishedScreenshot(step.screenshot) : undefined,
  }));
  return { title: capture.title, description: `${steps.length} ${steps.length === 1 ? "step" : "steps"} · Recorded ${capture.createdAt.slice(0, 10)}`,
    estimatedMinutes: 0, paperSize: "LETTER", chapters: [{ title: "", steps }] };
}

export function captureReadingHtml(capture: BrowserCapturePackage): string {
  return tutorialReadingHtml(captureDocument(capture), undefined, true);
}

export function captureReadingMarkdown(capture: BrowserCapturePackage): string {
  return tutorialMarkdown(captureDocument(capture), true);
}

export async function exportCaptureReadingGuide(capture: BrowserCapturePackage, format: "html" | "docx" | "pdf"): Promise<Blob> {
  if (format === "html") return new Blob([captureReadingHtml(capture)], { type: "text/html;charset=utf-8" });
  const document = captureDocument(capture);
  if (format === "docx") return tutorialWord(document, undefined, true);
  const { tutorialPdf } = await import("../export/pdf");
  return tutorialPdf(document, {}, true);
}
