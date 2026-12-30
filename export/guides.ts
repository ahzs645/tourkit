import { textDirection } from "../core/translation";
import { escapeHtml } from "../shared/escape-html";
import { writeHtml } from "../vendor/document-kit/runtime/html.mjs";
import { writeMarkdown } from "../vendor/document-kit/runtime/markdown.mjs";
import { tutorialGuideModel } from "./guide-model";
import type { TutorialDocument } from "./document";
import type { TutorialExportMetadata } from "./runtime";

export function tutorialReadingHtml(doc: TutorialDocument, metadata?: TutorialExportMetadata, capture = false): string {
  const html = writeHtml(tutorialGuideModel(doc, { format: "html", metadata, capture }), { responsive: true, offline: true });
  return doc.language ? html.replace('<html lang="en"', `<html lang="${escapeHtml(doc.language)}" dir="${textDirection(doc.language)}"`) : html;
}

export function tutorialMarkdown(doc: TutorialDocument, capture = false): string {
  return writeMarkdown(tutorialGuideModel(doc, { format: "markdown", capture }));
}

export async function tutorialWord(doc: TutorialDocument, metadata: TutorialExportMetadata = {}, capture = false): Promise<Blob> {
  const { writeDocx } = await import("../vendor/document-kit/runtime/docx.mjs");
  const bytes = await writeDocx(tutorialGuideModel(doc, { format: "docx", metadata, capture }), { creator: metadata.creator ?? "Tutorial Studio" });
  return new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

export async function tutorialPowerPoint(doc: TutorialDocument, metadata: TutorialExportMetadata = {}): Promise<Blob> {
  const { writeSlides } = await import("../vendor/document-kit/runtime/slides.mjs");
  const bytes = await writeSlides(tutorialGuideModel(doc, { format: "pptx", metadata }), {
    creator: metadata.creator ?? "Tutorial Studio", introLabel: `Tutorial · ${doc.estimatedMinutes} minutes`,
  });
  return new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}
