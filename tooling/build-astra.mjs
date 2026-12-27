import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function buildAstra(output, connected = false) {
  const result = await build({
    entryPoints: [path.resolve(import.meta.dirname, "../examples/astra/main.tsx")],
    bundle: true, format: "iife", write: false, outdir: output, minify: true,
    define: { "process.env.NODE_ENV": '"production"' }, target: "es2022",
    legalComments: "inline",
  });
  const contents = ext => result.outputFiles.find(f => f.path.endsWith(ext)).text;
  // A single page works on Pages, a local server or double-clicked from disk.
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tourkit · Show it once. Teach everyone.</title>
<style id="theme">${contents(".css")}</style></head>
<body><div id="root"></div><script type="application/json" id="lesson">${JSON.stringify({connected})}</script>
<script id="app">${contents(".js").replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, "index.html"), html);
  return html;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await buildAstra(path.resolve(process.argv[2] ?? ".tmp-tourkit-astra"));
}
