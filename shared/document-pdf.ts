import type { Document } from "../vendor/document-kit/model";
import type { NamedFont, PdfLayout } from "../vendor/document-kit/runtime/layout.mjs";

export function namedDocumentFonts(family: string, faces: readonly Uint8Array[]): NamedFont[] {
  return faces.map((bytes, index) => ({ family, bytes, weight: index % 2 ? 700 : 400, style: index < 2 ? "normal" : "italic" }));
}

export async function defaultDocumentFonts(): Promise<NamedFont[]> {
  const { roboto } = await import("../vendor/document-kit/fonts/roboto.mjs");
  return namedDocumentFonts("Roboto", roboto);
}

export async function layoutDocumentPdf(document: Document, namedFonts: readonly NamedFont[], tagged = true): Promise<PdfLayout> {
  const [{ writeDocx }, { layoutDocx }] = await Promise.all([
    import("../vendor/document-kit/runtime/docx.mjs"), import("../vendor/document-kit/runtime/layout.mjs"),
  ]);
  const word = await writeDocx(document);
  return layoutDocx(word, { namedFonts, tagged });
}
