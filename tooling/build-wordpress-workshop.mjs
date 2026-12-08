import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { createJiti } from "jiti";
import { pathToFileURL } from "node:url";
import { buildWordPressLesson } from "./build-wordpress-lesson.mjs";

const source = path.resolve(import.meta.dirname, "../examples/wordpress");
const workshop = path.join(source, "workshop");
const { importBrowserCapture } = await createJiti(import.meta.url).import("../browser-capture/archive.ts");

export async function buildWordPressWorkshop(output) {
  await mkdir(output, { recursive: true });
  const recipes = {};
  for (const slug of ["campus-manager", "research-team"]) {
    const lesson = path.join(output, slug);
    const archive = path.join(source, "captures", slug + ".tourkit");
    const capture = await importBrowserCapture(new Uint8Array(await readFile(archive)));
    await buildWordPressLesson(lesson, capture);
    await copyFile(archive, path.join(lesson, "lesson.tourkit"));
    await copyFile(path.join(source, "captures", slug + ".build.json"), path.join(lesson, "build.json"));
    await copyFile(path.join(source, slug + ".json"), path.join(lesson, "recipe.json"));
    recipes[slug] = JSON.parse(await readFile(path.join(lesson, "recipe.json"), "utf8"));
  }
  await build({ entryPoints: [path.join(workshop, "workshop.js")], outfile: path.join(output, "workshop.js"), bundle: true, format: "iife" });
  for (const file of ["workshop.css", "campus.webp", "research.webp", "research-team.mp4"]) await copyFile(path.join(workshop, file), path.join(output, file));
  await copyFile(path.join(source, "README.md"), path.join(output, "build-guide.md"));
  for (const file of ["FUNCTION-CATALOG.md", "ADMIN-INTEGRATION.md"]) await copyFile(path.join(source, file), path.join(output, file));
  await copyFile(path.join(source, "captures/wordpress-license.txt"), path.join(output, "wordpress-license.txt"));
  const template = await readFile(path.join(workshop, "index.html"), "utf8");
  await writeFile(path.join(output, "index.html"), template.replace("__WORKSHOP_PRESETS__", () => JSON.stringify(recipes).replaceAll("<", "\\u003c")));
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  await buildWordPressWorkshop(path.resolve(process.argv[2] ?? "output/wordpress-workshop"));
}
