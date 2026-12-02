import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function buildCapturePlayerRuntime() {
  const result = await build({
    absWorkingDir: directory,
    entryPoints: ["apps/capture-player/main.tsx"],
    bundle: true, format: "iife", platform: "browser", target: "es2022",
    outfile: "player.js", minify: true, write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const javascript = result.outputFiles.find((file) => file.path.endsWith(".js"))?.text;
  if (!javascript) throw new Error("The capture player build produced no JavaScript.");
  return { version: 1, javascript, css: result.outputFiles.filter((file) => file.path.endsWith(".css")).map((file) => file.text).join("\n") };
}

/** The extension can supply its own entry to load a recording from extension storage. */
export async function buildCaptureStudio(outputDirectory = path.join(directory, "dist-capture-studio"), options = {}) {
  const output = path.resolve(outputDirectory);
  const documentKit = process.env.TOURKIT_DOCUMENT_KIT ? path.resolve(process.env.TOURKIT_DOCUMENT_KIT) : null;
  const documentKitEntries = documentKit ? {
    "document-kit": path.join(documentKit, "dist/index.js"),
    "document-kit/docx": path.join(documentKit, "dist/docx.js"),
    "document-kit/html": path.join(documentKit, "dist/html.js"),
    "document-kit/layout": path.join(documentKit, "dist/layout.js"),
    "document-kit/fonts": path.join(documentKit, "fonts"),
  } : {};
  if (documentKit) {
    await readFile(documentKitEntries["document-kit"]).catch(error => {
      throw new Error("TOURKIT_DOCUMENT_KIT must point to a Document Kit checkout with npm ci and npm run build completed.", { cause: error });
    });
  }
  await mkdir(output, { recursive: true });
  await build({
    absWorkingDir: directory,
    entryPoints: { main: options.entryFile ?? "apps/capture-studio/main.tsx" },
    outdir: output, bundle: true, format: "iife", platform: "browser", target: "es2022",
    minify: true, sourcemap: false,
    define: { "process.env.NODE_ENV": '"production"' },
    ...(documentKit ? { alias: documentKitEntries, inject: ["tooling/build-document-kit-guide.mjs"], loader: { ".ttf": "binary" } } : {}),
  });
  const html = await readFile(path.join(directory, "apps/capture-studio/index.html"), "utf8");
  await writeFile(path.join(output, "index.html"), html);
  await writeFile(path.join(output, "player-runtime.json"), JSON.stringify(await buildCapturePlayerRuntime()));
  if (documentKit) {
    const notices = await Promise.all(["LICENSE", "NOTICE-REAMKIT.md", "fonts/LICENSE-OFL-Arimo.txt", "fonts/LICENSE-OFL-Noto-Sans-Symbols.txt"]
      .map(file => readFile(path.join(documentKit, file), "utf8")));
    await writeFile(path.join(output, "document-kit-notices.txt"), notices.join("\n\n"));
  }
  return output;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = await buildCaptureStudio(process.argv[2]);
  console.log(`Built captured-website Studio and offline player in ${output}.`);
}
