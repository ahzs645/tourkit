import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";

const [checkout] = process.argv.slice(2);
if (!checkout) throw new Error("Usage: node tooling/refresh-document-kit.mjs DOCUMENT_KIT_CHECKOUT");
const source = path.resolve(checkout);
const revision = execFileSync("git", ["-C", source, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (execFileSync("git", ["-C", source, "status", "--porcelain"], { encoding: "utf8" }).trim()) {
  throw new Error("Use a clean Document Kit checkout before refreshing the snapshot.");
}
execFileSync("npm", ["run", "build"], { cwd: source, stdio: "inherit" });
const target = path.resolve(import.meta.dirname, "../vendor/document-kit");
const output = path.join(target, "runtime");
const entryPoints = Object.fromEntries(["html", "docx", "layout", "markdown", "slides"].map(name => [name, `dist/${name}.js`]));
const result = await build({ absWorkingDir: source, entryPoints, outdir: output, bundle: true, splitting: true,
  format: "esm", platform: "browser", target: "es2022", minify: true, legalComments: "eof", write: false,
  external: ["docx", "fflate", "fast-xml-parser", "pptxgenjs"], outExtension: { ".js": ".mjs" } });
await rm(output, { recursive: true, force: true });
for (const file of result.outputFiles) {
  await mkdir(path.dirname(file.path), { recursive: true });
  await writeFile(file.path, file.contents);
}
const copies = {
  "model.d.ts": "dist/types/model/types.d.ts",
  "LICENSE": "LICENSE",
  "NOTICE-REAMKIT.md": "NOTICE-REAMKIT.md",
  "LICENSE-OFL-Noto-Sans-Symbols.txt": "fonts/LICENSE-OFL-Noto-Sans-Symbols.txt",
};
for (const [destination, original] of Object.entries(copies)) await copyFile(path.join(source, original), path.join(target, destination));
const declarations = {
  html: `export function writeHtml(source: Document, options?: { responsive?: boolean; offline?: boolean }): string;
export function writeHtmlFragments(source: Document, options?: { responsive?: boolean }): { css: string; bodies: string[] };`,
  markdown: 'export function writeMarkdown(source: Document): string;',
  slides: 'export function writeSlides(source: Document, options?: { creator?: string; introLabel?: string }): Promise<Uint8Array<ArrayBuffer>>;',
  docx: 'export function writeDocx(source: Document, options?: { creator?: string }): Promise<Uint8Array<ArrayBuffer>>;',
  layout: `export interface NamedFont { family: string; bytes: Uint8Array | ArrayBuffer; weight?: number; style?: "normal" | "italic" }
export interface PdfLayout {
  pageSizes: readonly { widthPt: number; heightPt: number }[];
  pageLines: readonly (readonly { text: string; x: number; y: number }[])[];
  losses: readonly { severity: string; feature: string; detail: string }[];
  toPdf(options?: { info?: { title?: string; author?: string; creator?: string; subject?: string } }): { bytes: Uint8Array<ArrayBuffer> };
}
export function layoutDocx(source: Uint8Array, options?: { namedFonts?: readonly NamedFont[]; tagged?: boolean }): Promise<PdfLayout>;`,
};
for (const [entry, body] of Object.entries(declarations)) await writeFile(path.join(output, `${entry}.d.mts`),
  `${entry === "layout" ? "" : 'import type { Document } from "../model";\n'}${body}\n`);
const files = [...Object.keys(copies), ...result.outputFiles.map(file => path.relative(target, file.path).split(path.sep).join("/")),
  ...Object.keys(declarations).map(entry => `runtime/${entry}.d.mts`),
  ...await readdir(path.join(target, "fonts")).then(names => names.map(name => `fonts/${name}`))].sort();
const checksums = Object.fromEntries(await Promise.all(files.map(async file => [file, createHash("sha256").update(await readFile(path.join(target, file))).digest("hex")])));
await writeFile(path.join(target, "provenance.json"), JSON.stringify({ repository: "https://github.com/ahzs645/document-kit", revision, files: checksums }, null, 2) + "\n");
