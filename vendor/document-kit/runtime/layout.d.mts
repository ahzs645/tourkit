export interface NamedFont { family: string; bytes: Uint8Array | ArrayBuffer; weight?: number; style?: "normal" | "italic" }
export interface PdfLayout {
  pageSizes: readonly { widthPt: number; heightPt: number }[];
  pageLines: readonly (readonly { text: string; x: number; y: number }[])[];
  losses: readonly { severity: string; feature: string; detail: string }[];
  toPdf(options?: { info?: { title?: string; author?: string; creator?: string; subject?: string } }): { bytes: Uint8Array<ArrayBuffer> };
}
export function layoutDocx(source: Uint8Array, options?: { namedFonts?: readonly NamedFont[]; tagged?: boolean }): Promise<PdfLayout>;
