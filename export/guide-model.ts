import { fieldLegend, referenceHeadings } from "../core/step-reference";
import { screenshotBytes, type TutorialScreenshot } from "../core/screenshot";
import type { Block, Document, FigureBlock, ParagraphBlock, Section } from "../vendor/document-kit/model";
import { documentStepTitle, stepParagraphs, type TutorialDocument, type TutorialDocumentStep } from "./document";
import { TutorialBrandingSchema } from "./options";
import type { TutorialExportMetadata } from "./runtime";

const templates = {
  guide: { margin: 48, text: 11, line: 1.3, image: 440, title: 26, chapter: 18, step: 13, gap: 10 },
  compact: { margin: 36, text: 10, line: 1.15, image: 340, title: 23, chapter: 16, step: 12, gap: 7 },
  presentation: { margin: 40, text: 12, line: 1.2, image: 340, title: 28, chapter: 18, step: 15, gap: 8 },
} as const;

interface GuideOptions {
  format: "html" | "docx" | "pdf" | "markdown" | "pptx";
  metadata?: TutorialExportMetadata;
  imageHeights?: ReadonlyMap<number, number>;
  measurement?: boolean;
  capture?: boolean;
}

export const guideParagraph = (content: ParagraphBlock["content"], options: Omit<ParagraphBlock, "type" | "content"> = {}): ParagraphBlock => ({ type: "paragraph", content, ...options });

export function guideFigure(screenshot: TutorialScreenshot, width: number, height: number, caption = screenshot.caption): FigureBlock {
  return { type: "figure", align: "left", image: { bytes: screenshotBytes(screenshot), width: screenshot.width, height: screenshot.height, format: "png" },
    fit: { width, height }, alt: screenshot.alt, caption: caption ? { text: caption, numbered: false } : undefined };
}

export function guideReference(step: TutorialDocumentStep, format: GuideOptions["format"], accent = "#145568"): Block[] {
  const body: Block[] = [];
  const label = (text: string) => guideParagraph({ type: "text", text, bold: true, color: accent }, { keepWithNext: true });
  const legend = fieldLegend(step.highlights);
  if (legend.length) body.push(guideParagraph(legend.join("   •   "), { style: "caption" }));
  const reference = step.reference;
  const decision = reference?.decision;
  if (decision) {
    body.push(label(decision.title), {
      type: "table", width: 100, columnWidths: [24, 38, 38],
      cellPadding: { top: 5, bottom: 5, left: 6, right: 6 }, spaceAfter: 10,
      rows: [
        { role: "header", repeat: true, keepWithNext: true, cells: decision.columns.map(content =>
          ({ content, shading: accent.replace("#", ""), text: { color: "ffffff", bold: true } })) },
        ...decision.rows.map((row, i) => ({ cells: row.map((content, j) =>
          ({ content, shading: i % 2 ? "ffffff" : "edf4f7", text: { bold: j === 0 } })) })),
      ],
    });
  }
  for (const key of ["faq", "troubleshooting"] as const) {
    if (!reference?.[key]?.length) continue;
    body.push(label(referenceHeadings[key]));
    for (const item of reference[key]) body.push(guideParagraph(item.answer, { disclosure: item.question }));
  }
  if (reference?.related?.length) {
    body.push(label(referenceHeadings.related));
    for (const item of reference.related) body.push(guideParagraph([
      { type: "text", text: item.title, link: item.href },
      ...(format === "pptx" || format === "pdf" ? [item.href.startsWith("/") ? " (open in the tutorial library)" : " — " + item.href] : []),
    ]));
  }
  return body;
}

export const imageMeasureStart = (number: number) => `DkImageStart${number}Marker`;
export const imageMeasureEnd = (number: number) => `DkImageEnd${number}Marker`;

export function tutorialGuideModel(doc: TutorialDocument, { format, metadata = {}, imageHeights, measurement = false, capture = false }: GuideOptions): Document {
  const brand = TutorialBrandingSchema.parse({ author: metadata.defaultAuthor, ...doc.branding });
  const isPdf = format === "pdf";
  const paged = isPdf || format === "docx";
  const cover = paged && doc.includeCover;
  const landscape = isPdf && doc.pdfTemplate === "presentation";
  const style = templates[isPdf ? doc.pdfTemplate ?? "guide" : "guide"];
  const paper = doc.paperSize === "LETTER" ? "letter" : "a4";
  const bottom = brand.footer ? Math.max(70, style.margin) : style.margin;
  const page: Section["page"] = { paper, orientation: landscape ? "landscape" : "portrait",
    margins: { top: style.margin, right: style.margin, bottom, left: style.margin, footer: 24 } };
  const width = (landscape ? paper === "letter" ? 792 : 841.89 : paper === "letter" ? 612 : 595.28) - 2 * style.margin;
  const bookmark = (kind: string, number: number) => `${kind}${paged ? "_" : "-"}${number}`;
  const minutes = `${doc.estimatedMinutes} minute guide`;
  const body: Block[] = [];
  if (brand.logo) body.push(guideFigure(brand.logo, 180, 72, ""));
  body.push(paged ? guideParagraph(doc.title, { style: "title", keepWithNext: true }) : { type: "heading", level: 1, content: doc.title });
  if (doc.description) body.push(guideParagraph(doc.description, { keepWithNext: true }));
  if (!capture) body.push(guideParagraph(minutes, { style: "subtitle", keepWithNext: !cover }));
  if (brand.organization || (brand.author && brand.author !== metadata.defaultAuthor)) {
    body.push(guideParagraph([brand.author, brand.organization].filter(Boolean).join(" · "), { style: "subtitle" }));
  }
  const toc = !capture && (format === "html" || (paged && doc.includeTableOfContents));
  if (toc) body.push({ type: "toc", title: "Contents", levels: 2, pageBreakBefore: cover });

  for (const [chapterIndex, chapter] of doc.chapters.entries()) {
    for (const [stepIndex, step] of chapter.steps.entries()) {
      const first = stepIndex === 0;
      const firstOverall = first && chapterIndex === 0;
      const breakBefore = format !== "pptx" && format !== "markdown" && !!(step.pageBreakBefore || landscape ||
        (isPdf && first && chapterIndex > 0 && doc.newPagePerChapter) || (isPdf && doc.newPagePerScreenshot && step.screenshot) ||
        (paged && firstOverall && (cover || toc)));
      if (first && chapter.title) {
        body.push({ type: "heading", level: 2, content: chapter.title, bookmark: bookmark("chapter", chapterIndex + 1), pageBreakBefore: breakBefore });
        if (chapter.description) body.push(guideParagraph(chapter.description, { keepWithNext: true }));
      }
      const kind = step.contentKind ?? "action";
      const ink = kind === "warning" ? "#8a3b0c" : kind === "tip" ? "#1b6140" : brand.accent;
      const title = documentStepTitle(step);
      body.push({ type: "heading", level: capture ? 2 : 3, content: kind === "action" ? title : { type: "text", text: title, color: ink },
        bookmark: bookmark("step", step.number), pageBreakBefore: breakBefore && !(first && chapter.title) });
      const paragraphs = stepParagraphs(step);
      for (const [index, text] of paragraphs.entries()) {
        body.push(guideParagraph(text, { keepWithNext: index + 1 < paragraphs.length || Boolean(step.screenshot),
          shading: kind === "warning" ? "fff3e8" : kind === "tip" ? "eaf7ef" : kind === "action" ? undefined : "eef3fa" }));
      }
      if (step.screenshot) {
        const caption = step.screenshot.caption ?? (format === "html" && !capture ? step.screenshot.alt : undefined);
        if (measurement) {
          body.push(guideParagraph(imageMeasureStart(step.number), { text: { size: 2 }, spacing: { before: 0, after: 0 } }));
          if (caption) body.push(guideParagraph(caption, { style: "caption" }));
          body.push(guideParagraph(imageMeasureEnd(step.number), { text: { size: 2 }, spacing: { before: 0, after: 0 } }));
        } else {
          body.push(guideFigure(step.screenshot, width, imageHeights?.get(step.number) ?? style.image, caption));
        }
      }
      body.push(...guideReference(step, format, brand.accent));
    }
  }
  const footer: Block[] = [guideParagraph([
    { type: "text", text: brand.footer }, { type: "tab" }, { type: "field", field: "page" },
    ...(isPdf ? [{ type: "text", text: " / " } as const, { type: "field", field: "pages" } as const] : []),
  ], { tabs: [{ at: "end", align: "right" }], text: { size: 9, color: "#516077" } })];
  return {
    metadata: { title: doc.title, description: doc.description, author: brand.author || undefined },
    theme: {
      body: { font: isPdf ? doc.pdfFont === "LiberationSans" ? "Liberation Sans" : "Roboto" : "Calibri", size: style.text, line: style.line, color: "#172238", after: style.gap },
      title: { align: "left", size: style.title, after: 16 }, subtitle: { align: "left", color: "#516077", size: 11 },
      headings: [
        { size: style.title, keepWithNext: true, before: 0, after: 16 },
        { size: style.chapter, color: brand.accent, keepWithNext: true, before: 18, after: 10 },
        { size: style.step, keepWithNext: true, before: 12, after: 8 },
      ],
      caption: { bold: false, italic: true, color: "#516077", size: Math.max(9, style.text - 1) }, link: { color: brand.accent },
    },
    sections: [{ page, body, ...(paged ? { footer } : {}) }],
  };
}
