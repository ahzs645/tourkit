import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createJiti } from "jiti";
import { buildCaptureStudio } from "./build-capture-studio.mjs";

const { browserCaptureInteractiveHtml } = await createJiti(import.meta.url).import("../browser-capture-export/interactive.ts");

/** Shared by the capture compiler and the static workshop built from saved lessons. */
export async function buildWordPressLesson(output, capture) {
  const studio = await buildCaptureStudio(path.join(output, "studio"), { entryFile: "examples/wordpress/studio.tsx" });
  const runtime = JSON.parse(await readFile(path.join(studio, "player-runtime.json"), "utf8"));
  await writeFile(path.join(output, "index.html"), browserCaptureInteractiveHtml(capture, runtime));
  // A classic local script and embedded project data also work when an author
  // opens the extracted studio/index.html without an HTTP server.
  const project = JSON.stringify({ capture, runtime }).replaceAll("<", "\\u003c");
  const templatePath = path.join(studio, "index.html");
  const template = await readFile(templatePath, "utf8");
  await writeFile(templatePath, template.replace('<script type="module" src="./main.js"></script>',
    () => `<script type="application/json" id="wordpress-project">${project}</script><script src="./main.js"></script>`));
  await rm(path.join(studio, "player-runtime.json"));
}
