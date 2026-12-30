// One spreadsheet per language for any number of lessons, so shared text is translated once.
import { mkdir, readFile, stat, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createJiti } from "jiti";

const USAGE = "Usage: npm run translations -- fr.csv lessons… [--language fr --apply ./translated]\nLessons are .tourkit files, captures or manifests as JSON (one or a list), or folders of them.";

const jiti = createJiti(import.meta.url);
const { parseTutorialManifest } = await jiti.import("../core/schema.ts");
const { LANGUAGE_TAG, parseTranslationCsv, reviewTranslation, translateTutorial, translationCsv, tutorialTexts } = await jiti.import("../core/translation.ts");
const { exportBrowserCaptureZip, importBrowserCapture } = await jiti.import("../browser-capture/archive.ts");
const { captureLanguages, captureTexts } = await jiti.import("../browser-capture/translation.ts");
const { parseBrowserCapture } = await jiti.import("../browser-capture/validation.ts");

async function lessonFiles(input) {
  if (!(await stat(input)).isDirectory()) return [input];
  const entries = await readdir(input, { withFileTypes: true });
  return entries.filter((entry) => entry.isFile() && /\.(?:tourkit|json)$/i.test(entry.name)).map((entry) => path.join(input, entry.name)).sort();
}

async function readLessons(file) {
  if (/\.(?:tourkit|zip)$/i.test(file)) return { file, archive: true, captures: [await importBrowserCapture(new Uint8Array(await readFile(file)))] };
  const value = JSON.parse(await readFile(file, "utf8"));
  if (value?.format === "tourkit-browser-capture") return { file, captures: [parseBrowserCapture(value)] };
  return { file, list: Array.isArray(value), manifests: [value].flat().map(parseTutorialManifest) };
}

/** Update the spreadsheet, and optionally write the lessons with it applied. */
export async function translateLessons({ csv, inputs, language, apply }) {
  if (apply && !(language && LANGUAGE_TAG.test(language))) throw new Error("Name the language to apply, for example --language fr.");
  const files = [];
  for (const file of (await Promise.all(inputs.map(lessonFiles))).flat()) files.push(await readLessons(file));
  const texts = new Map();
  const add = (id, found) => { for (const { text } of found) texts.set(text, [...texts.get(text) ?? [], id]); };
  for (const { captures = [], manifests = [] } of files) {
    for (const capture of captures) add(capture.id, captureTexts(capture));
    for (const manifest of manifests) add(manifest.id, tutorialTexts(manifest));
  }
  const saved = await readFile(csv, "utf8").then(parseTranslationCsv, (error) => { if (error.code === "ENOENT") return {}; throw error; });
  // Lessons that already carry this language add what the spreadsheet does not have.
  const strings = { ...Object.assign({}, ...files.flatMap(({ captures = [] }) => captures.flatMap((capture) => capture.translations?.filter((item) => item.language === language).map((item) => item.strings) ?? []))), ...saved };
  const review = reviewTranslation([...texts].map(([text, stepIds]) => ({ text, stepIds })), strings);
  const count = (status) => review.rows.filter((row) => row.status === status).length;
  // Translations no lesson uses stay at the end, in case their text returns.
  const unused = review.unused.map((text) => ({ text, stepIds: [], translation: strings[text] }));
  await writeFile(csv, translationCsv([...review.rows, ...unused], (ids) => ids.length ? `${ids.slice(0, 5).join(", ")}${ids.length > 5 ? ` and ${ids.length - 5} more` : ""}` : "Not used"));
  if (apply) {
    await mkdir(apply, { recursive: true });
    for (const { file, archive, list, captures, manifests } of files) {
      const target = path.join(apply, path.basename(file));
      if (path.resolve(target) === path.resolve(file)) throw new Error("Choose another folder, so the original lessons are kept.");
      if (captures) {
        const [capture] = captures;
        if (captureLanguages(capture)[0] === language) throw new Error(`${file} is already written in ${language}.`);
        const own = Object.fromEntries(captureTexts(capture).flatMap(({ text }) => strings[text] ? [[text, strings[text]]] : []));
        const next = parseBrowserCapture({ ...capture, translations: [...(capture.translations ?? []).filter((item) => item.language !== language), { language, strings: own }] });
        await writeFile(target, archive ? new Uint8Array(await (await exportBrowserCaptureZip(next)).arrayBuffer()) : JSON.stringify(next));
      } else {
        const next = manifests.map((manifest) => parseTutorialManifest(translateTutorial(manifest, strings)));
        await writeFile(target, JSON.stringify(list ? next : next[0]));
      }
    }
  }
  return { lessons: files.reduce((sum, { captures = [], manifests = [] }) => sum + captures.length + manifests.length, 0), texts: review.rows.length,
    translated: count("translated"), changed: count("changed"), missing: count("missing"), unused: unused.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals: [csv, ...inputs] } = parseArgs({ allowPositionals: true, options: { language: { type: "string" }, apply: { type: "string" }, help: { type: "boolean" } } });
  if (values.help || !csv || !inputs.length) { console.log(USAGE); process.exitCode = values.help ? 0 : 1; }
  else {
    const result = await translateLessons({ csv, inputs, ...values });
    console.log(`${result.lessons} lessons, ${result.texts} texts: ${result.translated} translated, ${result.changed} edited since, ${result.missing} missing${result.unused ? `, ${result.unused} no longer used` : ""}. Saved ${csv}.`);
    if (values.apply) console.log(`Translated lessons written to ${values.apply}.`);
  }
}
