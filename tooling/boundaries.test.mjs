import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { tourkitBoundaryIssues } from "./boundaries.mjs";

async function fixture(t, files) {
  const root = await mkdtemp(path.join(os.tmpdir(), "tourkit-boundary-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, "modules/tourkit", name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  return tourkitBoundaryIssues(path.join(root, "modules/tourkit"));
}

test("accepts internal dependencies and the existing external runtime dependencies", async (t) => {
  assert.deepEqual(await fixture(t, {
    "core/schema.ts": 'import { z } from "zod"; export const schema = z.string();',
    "player/index.ts": 'import React from "react"; export { schema } from "../core/schema";',
  }), []);
});

test("rejects application aliases, workspace packages, escaped re-exports and dynamic imports", async (t) => {
  const issues = await fixture(t, {
    "studio/bad.ts": [
      'import { catalog } from "@/lib/tutorials/catalog";',
      'export * from "../../../lib/tutorials/catalog";',
      'import type { Host } from "@webforms/mois-classic-host";',
      'const host = import("next/navigation");',
      'const types: import("@/lib/host-emulators/registry").Host = null;',
      'const dynamic = import(hostName);',
    ].join("\n"),
  });
  assert.equal(issues.length, 6);
  assert.ok(issues.some((issue) => issue.includes("outside tourkit")));
  assert.ok(issues.some((issue) => issue.includes("computed module import")));
});

test("keeps core independent of higher layers and reports broken relative imports", async (t) => {
  const issues = await fixture(t, {
    "core/bad.ts": 'import React from "react"; export * from "../player"; export * from "./missing";',
    "player/index.ts": 'export const player = true;',
  });
  assert.equal(issues.length, 3);
  assert.ok(issues.some((issue) => issue.includes("core must not depend")));
  assert.ok(issues.some((issue) => issue.includes("missing module")));
});

test("keeps stylesheet imports and Tailwind source scanning inside the module", async (t) => {
  const issues = await fixture(t, {
    "styles.css": '@import "tailwindcss"; @import "../../app/tailwind.css"; @source "../../components/**/*.tsx";',
  });
  assert.equal(issues.length, 2);
  assert.ok(issues.every((issue) => issue.includes("outside tourkit")));
});


test("README lists every public subpath, and only those", async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { exports } = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  const readme = await readFile(path.join(root, "README.md"), "utf8");
  const section = readme.slice(readme.indexOf("## Public entrypoints"));
  const listed = [...section.slice(0, section.indexOf("\n## ", 5)).matchAll(/^\| `([a-z-]+)` \|/gm)].map((match) => match[1]).sort();
  assert.deepEqual(listed, Object.keys(exports).map((key) => key.slice(2)).filter((key) => !key.endsWith(".css")).sort());
});

test("every public subpath has one source entry of the same name", async () => {
  // A host that compiles the checkout imports `<checkout>/<subpath>`, so that path must resolve and stay put.
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { exports } = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  const exists = (file) => readFile(path.join(root, file)).then(() => true, () => false);
  for (const name of Object.keys(exports).map((key) => key.slice(2)).filter((key) => !key.endsWith(".css"))) {
    const found = (await Promise.all([`${name}/index.ts`, `${name}.ts`].map(exists))).filter(Boolean);
    assert.equal(found.length, 1, `${name} needs exactly one of ${name}/index.ts and ${name}.ts`);
  }
});

/** Source files and packages that end up in the bundle, after unused exports are dropped. */
async function bundled(entry, options = {}) {
  const result = await build({
    absWorkingDir: path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), entryPoints: [entry], outdir: "out", bundle: true,
    format: "esm", platform: "browser", target: "es2022", packages: "external", jsx: "automatic", metafile: true, write: false, ...options,
  });
  const outputs = Object.values(result.metafile.outputs);
  return {
    files: outputs.flatMap(({ inputs }) => Object.keys(inputs).filter((file) => inputs[file].bytesInOutput > 0)),
    packages: outputs.flatMap(({ imports }) => imports.filter(({ external }) => external).map(({ path }) => path)),
  };
}

test("core stays free of React, and the library free of the capture engine and Capture Studio", async () => {
  const core = await bundled("core/index.ts");
  assert.deepEqual([...new Set(core.packages)], ["zod"]);
  assert.deepEqual(core.files.filter((file) => !file.startsWith("core/")), []);
  const library = await bundled("library/index.ts");
  assert.deepEqual(library.packages.filter((name) => name.startsWith("@rrweb/")), []);
  assert.deepEqual(library.files.filter((file) => file.startsWith("browser-capture")), []);
});

test("the offline capture player carries no application player, stores or manifest schema", async () => {
  const { files } = await bundled("apps/capture-player/main.tsx");
  assert.ok(files.includes("browser-capture-studio/player.tsx"));
  // The step card, its words and the placement maths are shared with the application player; nothing else of it may follow.
  const shared = ["player/step-card.tsx", "player/surface.ts", "player/types.ts", "player/card-placement.ts"];
  assert.deepEqual(files.filter((file) => !shared.includes(file) && /^(player|library|studio|recording)\/|^core\/schema\.ts$|^shared\/storage\.ts$/.test(file)), []);
});
