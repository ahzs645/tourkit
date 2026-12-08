import { defaultDocumentFonts, layoutDocumentPdf, namedDocumentFonts } from "../shared/document-pdf";
import { pdfReadyImage } from "../shared/pdf-image";
import type { NamedFont, PdfLayout } from "../vendor/document-kit/runtime/layout.mjs";
import type { TutorialDocument } from "./document";
import { imageMeasureEnd, imageMeasureStart, tutorialGuideModel } from "./guide-model";
import type { TutorialExportRuntime, TutorialPdfFontUrls } from "./runtime";

const sansFonts = new Map<string, Promise<NamedFont[]>>();

function liberationSans(urls: TutorialPdfFontUrls): Promise<NamedFont[]> {
  const files = [urls.normal, urls.bold, urls.italics, urls.bolditalics];
  if (files.some(url => typeof url !== "string" || !url.trim())) return Promise.reject(new Error("Provide all four Liberation Sans font assets, or choose Roboto."));
  const key = JSON.stringify(files);
  const existing = sansFonts.get(key);
  if (existing) return existing;
  const pending = Promise.all(files.map(async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("The PDF font could not be loaded. Try again or choose Roboto.");
    return new Uint8Array(await response.arrayBuffer());
  })).then(faces => namedDocumentFonts("Liberation Sans", faces)).catch(error => {
    sansFonts.delete(key);
    throw error;
  });
  sansFonts.set(key, pending);
  return pending;
}

async function pdfImages(doc: TutorialDocument): Promise<TutorialDocument> {
  const logo = doc.branding?.logo;
  return {
    ...doc,
    ...(doc.branding && logo ? { branding: { ...doc.branding, logo: { ...logo, dataUrl: await pdfReadyImage(logo.dataUrl) } } } : {}),
    chapters: await Promise.all(doc.chapters.map(async chapter => ({ ...chapter,
      steps: await Promise.all(chapter.steps.map(async step => step.screenshot
        ? { ...step, screenshot: { ...step.screenshot, dataUrl: await pdfReadyImage(step.screenshot.dataUrl) } } : step)),
    }))),
  };
}

function presentationImageHeights(doc: TutorialDocument, measured: PdfLayout): ReadonlyMap<number, number> {
  const markers = new Map(measured.pageLines.flatMap((lines, page) => lines.map(({ text, y }) => [text, { page, y }] as const)));
  const heights = new Map<number, number>();
  const bottom = doc.branding?.footer ? 70 : 40;
  for (const step of doc.chapters.flatMap(chapter => chapter.steps)) {
    if (!step.screenshot) continue;
    const start = markers.get(imageMeasureStart(step.number));
    const end = markers.get(imageMeasureEnd(step.number));
    if (!start || !end || start.page !== end.page) continue;
    const remaining = measured.pageSizes[end.page].heightPt - end.y - bottom - 14;
    // Give the figure a continuation page when shrinking it would obscure the controls.
    if (remaining >= 160) heights.set(step.number, Math.min(remaining, 340));
  }
  return heights;
}

export async function tutorialPdf(source: TutorialDocument, runtime: Pick<TutorialExportRuntime, "pdfFonts" | "metadata"> = {}, capture = false): Promise<Blob> {
  const usesLiberation = source.pdfFont === "LiberationSans";
  if (usesLiberation && !runtime.pdfFonts?.LiberationSans) {
    throw new Error("Liberation Sans is not configured for this application. Choose Roboto or provide all four font assets.");
  }
  const [doc, fonts] = await Promise.all([
    pdfImages(source), usesLiberation ? liberationSans(runtime.pdfFonts!.LiberationSans!) : defaultDocumentFonts(),
  ]);
  const options = { format: "pdf", metadata: runtime.metadata, capture } as const;
  let imageHeights: ReadonlyMap<number, number> | undefined;
  if (doc.pdfTemplate === "presentation" && doc.chapters.some(chapter => chapter.steps.some(step => step.screenshot))) {
    const measured = await layoutDocumentPdf(tutorialGuideModel(doc, { ...options, measurement: true }), fonts, false);
    imageHeights = presentationImageHeights(doc, measured);
  }
  const model = tutorialGuideModel(doc, { ...options, imageHeights });
  const layout = await layoutDocumentPdf(model, fonts);
  const { bytes } = layout.toPdf({ info: { title: doc.title, author: model.metadata?.author ?? "",
    subject: doc.description, creator: doc.branding?.organization || runtime.metadata?.creator || "Tutorial Studio" } });
  return new Blob([bytes], { type: "application/pdf" });
}
