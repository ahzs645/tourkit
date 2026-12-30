import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compile, optimize } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The utilities used in `sources` ({ content, extension }), on Tailwind's base styles and the Tourkit theme. */
export async function compileTailwind(sources, file = "styles.css") {
  const compiler = await compile('@import "tailwindcss" source(none);@import "./ui/theme.css";', { base: root, onDependency() {} });
  return optimize(compiler.build(new Scanner({}).scanFiles(sources)), { file }).code;
}

/** This repository's own modules in an esbuild metafile: what a page can take class names from. */
export function bundledModules(metafile) {
  return Object.keys(metafile.inputs).filter((file) => !file.split(path.sep).includes("node_modules") && !file.startsWith("(disabled):"));
}

/** Those modules as Tailwind sources. The generated Document Kit has no Tourkit classes. */
export async function tailwindSources(modules) {
  return Promise.all(modules.filter((file) => !file.startsWith("vendor/document-kit/") && !file.endsWith(".css"))
    .map(async (file) => ({ content: await readFile(path.resolve(root, file), "utf8"), extension: path.extname(file).slice(1) })));
}
