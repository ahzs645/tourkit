import { describe, expect, it, onTestFinished, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { PDFArray, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "@cantoo/pdf-lib";
import { deflateSync, inflateSync } from "node:zlib";
import type { TutorialDocument } from "./document";
import { tutorialPdf } from "./pdf";
import { tutorialGuideModel } from "./guide-model";
import { TutorialExportOptionsSchema } from "./options";

function chunk(type: string, bytes: Buffer) {
  const payload = Buffer.concat([Buffer.from(type), bytes]);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const header = Buffer.alloc(4); header.writeUInt32BE(bytes.length);
  const footer = Buffer.alloc(4); footer.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([header, payload, footer]);
}

// A real, compressible 800 x 600 PNG exercises image placement without a large fixture.
function screenshot() {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(800, 0); header.writeUInt32BE(600, 4); header[8] = 8; header[9] = 2;
  const rows = Buffer.alloc(600 * (800 * 3 + 1), 255);
  for (let row = 0; row < 600; row++) rows[row * (800 * 3 + 1)] = 0;
  const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
  return { dataUrl: `data:image/png;base64,${png.toString("base64")}`, width: 800, height: 600, alt: "Synthetic screenshot" };
}

function guide(): TutorialDocument {
  return { title: "PDF layout test", description: "Synthetic tutorial", estimatedMinutes: 4,
    chapters: [{ title: "First section", description: "Section introduction", steps: [
      { number: 1, title: "First step", instruction: "Read the interface.", screenshot: screenshot() },
      { number: 2, title: "Second step", instruction: "Select the next control.", screenshot: screenshot() },
    ] }, { title: "Second section", steps: [
      { number: 3, title: "Text step", instruction: "A deliberate instruction without an image." },
    ] }] };
}
const model = (doc: TutorialDocument) => tutorialGuideModel(doc, { format: "pdf" });

const layout = async (doc: TutorialDocument) => {
  const { defaultDocumentFonts, layoutDocumentPdf } = await import("../shared/document-pdf");
  return layoutDocumentPdf(model(doc), await defaultDocumentFonts());
};

const isPageBreak = (doc: TutorialDocument, bookmark: string) => model(doc).sections[0].body.some(block =>
  block.type === "heading" && block.bookmark === bookmark && block.pageBreakBefore);

describe("tutorial PDF layout", () => {
  it("moves a short step with its image while keeping the guide introduction", async () => {
    const result = await layout(guide());
    const pages = result.pageLines.map(lines => lines.map(line => line.text).join(" "));
    expect(pages[0]).toContain("1. First step");
    expect(pages[1]).toContain("2. Second step");
  });

  it("starts each requested break once and carries the chapter heading with the first step", () => {
    const doc = guide(); doc.newPagePerChapter = true; doc.newPagePerScreenshot = true;
    expect(isPageBreak(doc, "chapter_1")).toBe(true);
    expect(isPageBreak(doc, "step_1")).toBe(false);
    expect(isPageBreak(doc, "step_2")).toBe(true);
    expect(isPageBreak(doc, "chapter_2")).toBe(true);
    doc.newPagePerChapter = false;
    expect(isPageBreak(doc, "chapter_2")).toBe(false);
  });

  it("keeps the title with the first section unless a cover or explicit step break is requested", async () => {
    const doc: TutorialDocument = { title: "Setup guide", description: "Synthetic navigation lesson", estimatedMinutes: 2,
      newPagePerChapter: true, chapters: [
        { title: "Lesson setup", steps: [{ number: 0, title: "Before you begin", contentKind: "prerequisite", instruction: "Use the synthetic training stage." }] },
        { title: "Navigation", steps: [{ number: 1, title: "Open Measures", instruction: "Open the training list." }] },
      ] };
    expect(isPageBreak(doc, "chapter_1")).toBe(false);
    expect(isPageBreak(doc, "chapter_2")).toBe(true);
    expect((await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer())).getPageCount()).toBe(2);
    doc.includeCover = true;
    expect((await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer())).getPageCount()).toBe(3);
    doc.includeCover = false; doc.chapters[0].steps[0].pageBreakBefore = true;
    expect(isPageBreak(doc, "chapter_1")).toBe(true);
    expect((await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer())).getPageCount()).toBe(3);
  });

  it("produces distinct compact and landscape templates and upgrades saved options", () => {
    expect(TutorialExportOptionsSchema.parse({ paperSize: "LETTER" })).toMatchObject({ pdfTemplate: "guide", newPagePerChapter: false, newPagePerScreenshot: false });
    expect(TutorialExportOptionsSchema.safeParse({ pdfTemplate: "unknown" }).success).toBe(false);
    const doc = guide(); doc.pdfTemplate = "compact";
    expect(model(doc).theme?.body?.size).toBe(10);
    doc.pdfTemplate = "presentation";
    expect(model(doc).sections[0].page?.orientation).toBe("landscape");
  });

  it("avoids repeating a step number already present in its title without editing source text", () => {
    const doc = guide(); doc.chapters[0].steps[0].title = "1 · Main Menu";
    expect(JSON.stringify(model(doc).sections)).toContain('"content":"1. Main Menu"');
    expect(doc.chapters[0].steps[0].title).toBe("1 · Main Menu");
    doc.chapters[0].steps[0].title = "2 · Other number";
    expect(JSON.stringify(model(doc).sections)).toContain('"content":"1. 2 · Other number"');
  });

  it("generates actual PDFs without image-only overflow or duplicate empty pages", async () => {
    const doc = guide();
    const pdf = await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer());
    expect(pdf.getPageCount()).toBe(2);
    doc.newPagePerChapter = true; doc.newPagePerScreenshot = true;
    const paged = await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer());
    expect(paged.getPageCount()).toBe(4); // intro, two illustrated steps, final section
    doc.pdfTemplate = "presentation";
    const presentation = await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer());
    expect(presentation.getPageCount()).toBe(4);
    expect(presentation.getPage(0).getWidth()).toBeGreaterThan(presentation.getPage(0).getHeight());
  });

  it("embeds translucent screenshots and logos without a worker, flattened onto the white page", async () => {
    vi.stubGlobal("Worker", class { constructor() { throw new Error("Document export started a Web Worker"); } });
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const header = Buffer.alloc(13);
    header.writeUInt32BE(2, 0); header.writeUInt32BE(1, 4); header[8] = 8; header[9] = 6;
    const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header),
      chunk("IDAT", deflateSync(Buffer.from([0, 10, 20, 30, 255, 0, 0, 0, 128]))), chunk("IEND", Buffer.alloc(0))]);
    const image = { dataUrl: `data:image/png;base64,${png.toString("base64")}`, width: 2, height: 1, alt: "Translucent screenshot" };
    const doc = guide();
    doc.branding = TutorialExportOptionsSchema.parse({ branding: { logo: image } }).branding;
    doc.chapters = [{ title: "Translucent", steps: [{ number: 1, title: "Look", instruction: "Look at the screen.", screenshot: image }] }];
    const pdf = await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer());
    const images = pdf.context.enumerateIndirectObjects().map(([, object]) => object)
      .filter((object): object is PDFRawStream => object instanceof PDFRawStream && object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"));
    expect(images.length).toBeGreaterThan(0);
    for (const embedded of images) {
      expect(embedded.dict.get(PDFName.of("SMask"))).toBeUndefined();
      expect(embedded.dict.get(PDFName.of("ColorSpace"))).toBe(PDFName.of("DeviceRGB"));
      // The opaque pixel is unchanged. The half-transparent black pixel is blended onto white.
      expect([...inflateSync(embedded.contents)]).toEqual([10, 20, 30, 127, 127, 127]);
    }
    expect(doc.chapters[0].steps[0].screenshot!.dataUrl).toBe(image.dataUrl);
  });

  it("preserves a step longer than a page rather than making its stack unbreakable", async () => {
    const doc = guide();
    doc.chapters = [{ title: "Long section", steps: [{ number: 1, title: "Long step", instruction: "Long text continues on subsequent pages. ".repeat(250) }] }];
    const pdf = await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer());
    expect(pdf.getPageCount()).toBeGreaterThan(2);
  });

  it("fits landscape screenshots below the measured chapter and instruction text", async () => {
    const doc = guide(); doc.pdfTemplate = "presentation";
    doc.chapters = [{ title: "Where the work happens", description: "The content area, the buttons above it, and the bar that says what is open.", steps: [{
      number: 1, title: "Content Area", screenshot: screenshot(),
      instruction: "This is where you read and enter information. The manual splits it in two: the Records List, a chronological list of what is already on file, and the Record Details beneath it for whichever row you select. Open Measures to see both halves.",
      outcome: "the Measures window is open.",
    }] }];
    const pdf = await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer());
    expect(pdf.getPageCount()).toBe(2); // introduction and one complete illustrated slide
  });

  it("keeps long-step landscape images readable when they need a continuation page", async () => {
    const doc = guide(); doc.pdfTemplate = "presentation";
    doc.chapters = [{ title: "Long explanation", steps: [{ number: 1, title: "Read before continuing", instruction: "Read this long explanation.\n".repeat(20), screenshot: screenshot() }] }];
    const pdf = await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer());
    const imageHeights: number[] = [];
    for (const page of pdf.getPages()) {
      const contents = page.node.Contents();
      const streams = contents instanceof PDFArray ? contents.asArray().map((entry) => pdf.context.lookup(entry)) : [contents];
      for (const stream of streams) {
        if (!(stream instanceof PDFRawStream)) continue;
        const commands = new TextDecoder().decode(decodePDFRawStream(stream).decode());
        for (const match of commands.matchAll(/[\d.]+ 0 0 ([\d.]+) -?[\d.]+ -?[\d.]+ cm\s*\/Im\d+ Do/g)) imageHeights.push(Number(match[1]));
      }
    }
    expect(imageHeights).toHaveLength(1);
    expect(imageHeights[0]).toBeGreaterThanOrEqual(160);
  });

  it("generates linked contents, a cover, a caption and a separately paged editorial block with branding", async () => {
    const doc = guide(); doc.includeCover = true; doc.includeTableOfContents = true;
    doc.branding = TutorialExportOptionsSchema.parse({ branding: { accent: "#1c6679", author: "Tutorial team", organization: "Example training", footer: "Synthetic training guide" } }).branding;
    doc.chapters = [{ title: "Orientation", steps: [
      { number: 1, actionNumber: 1, title: "Read the menu", instruction: "Review the menu.", screenshot: { ...screenshot(), caption: "The menu in the synthetic interface." } },
      { number: 2, title: "Training environment", contentKind: "warning", pageBreakBefore: true, instruction: "Use synthetic records for this training." },
    ] }];
    const definition = model(doc);
    expect(JSON.stringify(definition.sections)).toContain('"text":"Warning: Training environment"');
    expect(definition.sections[0].body).toContainEqual(expect.objectContaining({ type: "toc", levels: 2 }));
    expect(JSON.stringify(definition.sections)).toContain("The menu in the synthetic interface.");
    expect(definition.theme?.headings?.[1]?.color).toBe("#1c6679");
    const pdf = await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer());
    expect(pdf.getAuthor()).toBe("Tutorial team");
    expect(pdf.getPageCount()).toBe(4);
    expect(pdf.getPage(1).node.Annots()?.size()).toBeGreaterThan(0);
  });

  it("fits landscape images with multi-line captions above a branded footer", async () => {
    const doc = guide(); doc.pdfTemplate = "presentation";
    doc.branding = TutorialExportOptionsSchema.parse({ branding: { footer: "Synthetic training guide" } }).branding;
    doc.chapters = [{ title: "Read the interface", description: "Review the window before choosing the next action.", steps: [{
      number: 1, title: "Look at the menu", instruction: "Review the synthetic interface. ".repeat(5),
      screenshot: { ...screenshot(), caption: "This caption explains the interface and the highlighted control in enough detail to wrap across several lines. ".repeat(3) },
    }] }];
    const pdf = await PDFDocument.load(await (await tutorialPdf(doc)).arrayBuffer());
    expect(pdf.getPageCount()).toBe(2); // introduction and one complete illustrated slide
  });

  it("reports missing optional assets without silently changing the requested font", async () => {
    const doc = guide(); doc.pdfFont = "LiberationSans";
    await expect(tutorialPdf(doc)).rejects.toThrow("Liberation Sans is not configured");
  });

  it("embeds the alternate font through explicit font assets below a deployment base path", async () => {
    const fontDirectory = dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));
    const fetcher = vi.fn(async (path: string) => {
      const bytes = await readFile(join(fontDirectory, "standard_fonts", path.split("/").at(-1)!));
      return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    });
    vi.stubGlobal("fetch", fetcher);
    try {
      const doc = guide(); doc.pdfFont = "LiberationSans"; doc.chapters[0].steps[0].instruction = "Embedded local font.";
      const pdf = await PDFDocument.load(await (await tutorialPdf(doc, { pdfFonts: { LiberationSans: { normal: "/training-assets/vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf", bold: "/training-assets/vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf", italics: "/training-assets/vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf", bolditalics: "/training-assets/vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf" } } })).arrayBuffer());
      expect(pdf.getPageCount()).toBeGreaterThan(0);
      expect(fetcher).toHaveBeenCalledTimes(4);
      expect(fetcher).toHaveBeenCalledWith("/training-assets/vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf");
    } finally { vi.unstubAllGlobals(); }
  });
});



describe("procedure print styles", () => {
  it("pairs instructions with images, without moving long paragraphs into unsplittable cells", () => {
    const doc = guide();
    doc.pdfTemplate = "illustrated";
    doc.chapters[0].steps[1].instruction = "Long instructions. ".repeat(50);
    const section = model(doc).sections[0];
    expect(section.page?.orientation).toBe("landscape");
    expect(section.body.filter(b => b.type === "table")).toHaveLength(1);
    expect(section.body.some(b => b.type === "figure")).toBe(true);
  });

  it("keeps setup, numbers only actions, and prints review fields only in PDF", () => {
    const doc = guide();
    doc.chapters.unshift({ title: "Lesson setup", steps: [{ number: 0, title: "Before starting", instruction: "Check access.", contentKind: "prerequisite" }] });
    doc.pdfTemplate = "checklist";
    doc.print = TutorialExportOptionsSchema.parse({ pdfSetup: "appendix", pdfOwner: "Training desk", pdfStatus: "Draft", pdfReviewDate: "2027-02-28" });
    const output = JSON.stringify(model(doc));
    expect(output).toContain("[   ]   1. First step");
    expect(output.indexOf("Lesson setup")).toBeGreaterThan(output.indexOf("Text step"));
    expect(output).toContain("Training desk");
    doc.print = TutorialExportOptionsSchema.parse({ pdfSetup: "omit" });
    const handout = JSON.stringify(model(doc));
    expect(handout).not.toContain("Check access.");
    expect(handout).toContain("First step");
    expect(JSON.stringify(tutorialGuideModel(doc, { format: "html" }))).toContain("Check access.");
    expect(output).toContain("2027-02-28");
    expect(JSON.stringify(tutorialGuideModel(doc, { format: "html" }))).not.toContain("Training desk");
    expect(TutorialExportOptionsSchema.safeParse({ pdfReviewDate: "2027-02-29" }).success).toBe(false);
  });
});

it("prints a quick guide with a running header and numbered inline directions", () => {
  const doc = guide();
  doc.pdfTemplate = "quick";
  const page = model(doc).sections[0];
  expect(JSON.stringify(page.header)).toContain("QUICK STEPS");
  expect(page.body.some(block => block.type === "paragraph" && JSON.stringify(block).includes("1. First step"))).toBe(true);
  expect(page.body.some(block => block.type === "figure")).toBe(true);
});
