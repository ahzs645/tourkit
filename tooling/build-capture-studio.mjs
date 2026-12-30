import { build, transform } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundledModules, compileTailwind, tailwindSources } from "./tailwind.mjs";
import { writeDocumentKitNotices } from "./verify-vendor.mjs";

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

/**
 * One page that mounts the Studio, as `<name>.js` and `<name>.css`. The Studio
 * uses the shared ui/ controls, so its page carries their Tailwind utilities.
 * The learner's player above does not: exported lessons stay small and keep
 * the browser's own base styles.
 */
export async function bundleStudioPage(entryFile, output, name, options = {}) {
  const result = await build({
    absWorkingDir: directory,
    entryPoints: { [name]: entryFile },
    outdir: output, bundle: true, format: "iife", platform: "browser", target: "es2022",
    minify: true, sourcemap: false, write: false, metafile: true,
    define: { "process.env.NODE_ENV": '"production"' }, ...options,
  });
  const utilities = await compileTailwind(await tailwindSources(bundledModules(result.metafile)), `${name}.css`);
  // Tourkit's own rules follow the utilities, which sit in cascade layers.
  const componentStyles = result.outputFiles.filter((file) => file.path.endsWith(".css")).map((file) => file.text);
  const styles = await transform([utilities, ...componentStyles].join("\n"), { loader: "css", minify: true });
  await mkdir(output, { recursive: true });
  for (const file of result.outputFiles.filter((file) => !file.path.endsWith(".css"))) await writeFile(file.path, file.contents);
  await writeFile(path.join(output, `${name}.css`), styles.code);
}

/** The extension can supply its own entry to load a recording from extension storage. */
export async function buildCaptureStudio(outputDirectory = path.join(directory, "dist-capture-studio"), options = {}) {
  const output = path.resolve(outputDirectory);
  await bundleStudioPage(options.entryFile ?? "apps/capture-studio/main.tsx", output, "main");
  const html = await readFile(path.join(directory, "apps/capture-studio/index.html"), "utf8");
  await writeFile(path.join(output, "index.html"), html);
  await writeFile(path.join(output, "player-runtime.json"), JSON.stringify(await buildCapturePlayerRuntime()));
  await writeDocumentKitNotices(directory, output);
  return output;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = await buildCaptureStudio(process.argv[2]);
  // A local file cannot fetch player-runtime.json from a sibling file in
  // Chrome. Ship an additional single-file editor for offline authoring.
  const [shell, script, styles, runtime, notices] = await Promise.all(
    ["index.html", "main.js", "main.css", "player-runtime.json", "document-kit-notices.txt"].map(file => readFile(path.join(output, file), "utf8")));
  const single = shell.replace('<link rel="stylesheet" href="./main.css">', () => "<style>" + styles.replace(/<\/style/gi, "<\\/style") + "</style>")
    .replace('<script type="module" src="./main.js"></script>', () =>
      '<script type="application/json" id="tourkit-player-runtime">' + runtime.replace(/</g, "\\u003c") + "</script>" +
      '<script type="text/plain" id="third-party-notices">' + notices.replace(/<\/script/gi, "<\\/script") + "</script>" +
      "<script>" + script.replace(/<\/script/gi, "<\\/script") + "</script>");
  await writeFile(path.join(output, "studio.html"), single);
  console.log(`Built captured-website Studio and offline player in ${output}.`);
}
