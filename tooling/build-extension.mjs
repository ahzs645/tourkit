import { build } from "esbuild";
import { mkdir, rm, writeFile, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildCaptureStudio, bundleStudioPage } from "./build-capture-studio.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const advanced = process.argv.includes("--advanced");
const output = path.join(root, advanced ? "dist-extension-advanced" : "dist-extension");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const shared = { absWorkingDir: root, bundle: true, platform: "browser", target: "chrome120", minify: true, legalComments: "eof", sourcemap: false };
await build({ ...shared, entryPoints: ["apps/recorder-extension/background.ts"], outfile: path.join(output, "background.js"), format: "esm" });
await build({ ...shared, entryPoints: ["apps/recorder-extension/content.ts"], outfile: path.join(output, "content.js"), format: "iife" });
await build({ ...shared, entryPoints: ["apps/recorder-extension/ui.ts"], outfile: path.join(output, "ui.js"), format: "esm" });
await buildCaptureStudio(path.join(output, "studio"));
await bundleStudioPage("apps/recorder-extension/studio.ts", output, "studio", { format: "esm", target: shared.target, legalComments: shared.legalComments });
// The Studio's standalone export fetches this static, packaged runtime. It is
// bundled at build time; no recorder/player code is downloaded from a CDN.
await copyFile(path.join(output, "studio", "player-runtime.json"), path.join(output, "player-runtime.json"));
await build({ ...shared, entryPoints: ["apps/recorder-extension/ui.css"], outfile: path.join(output, "ui.css") });
const html = (title, body, script, css) => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>${title}</title><link rel="stylesheet" href="${css}"></head><body ${body}><main id="app"></main><script type="module" src="${script}"></script></body></html>\n`;
await writeFile(path.join(output, "popup.html"), html("Tourkit recorder", 'class="tourkit-root" data-view="popup"', "ui.js", "ui.css"));
await writeFile(path.join(output, "dashboard.html"), html("Tourkit recordings", 'class="tourkit-root" data-view="dashboard"', "ui.js", "ui.css"));
await writeFile(path.join(output, "studio.html"), html("Tourkit Capture Studio", 'style="margin:0"', "studio.js", "studio.css"));
const manifest = {
  manifest_version: 3, name: advanced ? "Tourkit Recorder · Local demos" : "Tourkit Recorder", version: "0.3.0", minimum_chrome_version: "120",
  description: "Record real interface elements and actions, then edit and share a self-contained Tourkit walkthrough.",
  action: { default_title: "Record with Tourkit", default_popup: "popup.html" },
  background: { service_worker: "background.js", type: "module" },
  commands: { "capture-checkpoint": { suggested_key: { default: "Alt+Shift+Y" }, description: "Capture a Tourkit checkpoint" } },
  permissions: ["activeTab", "scripting", "storage", "downloads", ...(advanced ? ["debugger"] : [])],
  optional_host_permissions: ["https://*/*", "http://*/*"],
  content_security_policy: { extension_pages: "script-src 'self'; object-src 'none'; base-uri 'none'" },
};
await writeFile(path.join(output, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
await copyFile(path.join(root, "apps/recorder-extension/README.md"), path.join(output, "README.md"));
await copyFile(path.join(root, "LICENSE"), path.join(output, "LICENSE"));
await writeFile(path.join(output, "THIRD_PARTY_NOTICES.txt"), "Tourkit Recorder includes rrweb/@rrweb/record and @rrweb/replay (MIT), React (MIT), JSZip (MIT), React Flow (MIT), dagre (MIT), and Zod (MIT). Dependency license notices are preserved in bundled JavaScript. See package-lock.json in the source repository for exact versions.\n");
console.log(`Built Tourkit Recorder in ${output}. Load this directory as an unpacked extension in chrome://extensions.`);
