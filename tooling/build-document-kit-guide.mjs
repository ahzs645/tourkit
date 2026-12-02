import { document, figure, heading, image, paragraph, section } from "document-kit";
import { writeDocx } from "document-kit/docx";
import { writeHtml } from "document-kit/html";
import { docxToPdf } from "document-kit/layout";
import regular from "document-kit/fonts/Arimo-Regular.ttf";
import bold from "document-kit/fonts/Arimo-Bold.ttf";
import italic from "document-kit/fonts/Arimo-Italic.ttf";
import boldItalic from "document-kit/fonts/Arimo-BoldItalic.ttf";
import { publishedScreenshot, screenshotBytes } from "../core/screenshot";

const family = "Arimo";
const fonts = [
  { family, bytes: regular }, { family, weight: 700, bytes: bold },
  { family, italic: true, bytes: italic }, { family, weight: 700, italic: true, bytes: boldItalic },
];
const htmlPolicy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">';
const narrowGuide = `<style>@media screen and (max-width:840px){
  .dk-sheet{width:auto;min-height:0;margin:0;padding:24px 20px;box-shadow:none}
  .dk-body img{max-width:100%;height:auto!important}
}</style>`;

/** The same document model writes all three guides from the edited recording. */
export async function tourkitBuildGuideExporter(capture, format) {
  const steps = capture.steps.filter(step => !step.disabled);
  const body = [heading(1, capture.title), paragraph(`${steps.length} ${steps.length === 1 ? "step" : "steps"} · Recorded ${capture.createdAt.slice(0, 10)}`, { style: "subtitle" })];
  for (const [index, step] of steps.entries()) {
    body.push(heading(2, `${index + 1}. ${step.title}`), paragraph(step.instruction));
    if (step.screenshot) {
      const shot = publishedScreenshot(step.screenshot);
      body.push(figure(image(screenshotBytes(shot), { width: shot.width, height: shot.height }), {
        alt: shot.alt,
        fit: { width: 490, height: 350 },
        caption: shot.caption ? { text: shot.caption, numbered: false } : undefined,
      }));
    }
  }
  const guide = document([section(body)], {
    theme: { body: { font: family } },
    metadata: { title: capture.title, created: capture.createdAt, modified: capture.updatedAt },
  });
  if (format === "html") {
    const html = writeHtml(guide, { fonts })
      .replace('<meta charset="utf-8">', `<meta charset="utf-8">${htmlPolicy}`)
      .replace("</head>", `${narrowGuide}</head>`);
    return new Blob([html], { type: "text/html;charset=utf-8" });
  }
  const word = await writeDocx(guide, { embedFonts: fonts });
  if (format === "docx") return new Blob([word], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  const { bytes } = await docxToPdf(word, { namedFonts: fonts, tagged: true });
  return new Blob([bytes], { type: "application/pdf" });
}
