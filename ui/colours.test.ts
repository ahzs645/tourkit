import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const NAMED = new Set(("aqua azure beige bisque black blue brown coral crimson cyan fuchsia gold gray green grey indigo ivory khaki lavender lime linen magenta "
  + "maroon navy olive orange orchid peru pink plum purple red salmon seashell sienna silver snow tan teal thistle tomato turquoise violet wheat white yellow").split(" "));
const FUNCTIONS = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;

/** Colours written as values. `--tk-captured-*` names the few that belong to the recording rather than the interface. */
function colourLiterals(css: string): string[] {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...rules.matchAll(/([-\w]+)\s*:\s*([^;{}]+)(?=[;}])/g)]
    .filter(([, property]) => !property.startsWith("--tk-captured-"))
    .filter(([, , value]) => /#[\da-f]{3,8}\b/i.test(value) || FUNCTIONS.test(value)
      || value.replace(/var\([^)]*\)/g, "").split(/[^-\w]+/).some((word) => NAMED.has(word.toLowerCase())))
    .map(([declaration]) => declaration.trim());
}

it("recognises a colour literal", () => {
  expect(colourLiterals(".a{--tk-captured-white:#fff;color:var(--tourkit-ink);background:white;border:1px solid #abc}.b{fill:rgb(0 0 0 / 1)}"))
    .toEqual(["background:white", "border:1px solid #abc", "fill:rgb(0 0 0 / 1)"]);
});

it.each(["browser-capture-studio/capture-studio.css", "apps/recorder-extension/ui.css"])("takes every colour in %s from the Tourkit tokens", async (file) => {
  const css = await readFile(path.join(root, file), "utf8");
  expect(colourLiterals(css)).toEqual([]);
  const defined = await readFile(path.join(root, "ui/tokens.css"), "utf8");
  for (const [, token] of css.matchAll(/var\((--tourkit-[-\w]+)\)/g)) expect(defined, token).toContain(`${token}:`);
});

it("uses one accent: brand, never sky, outside the chapter hues", async () => {
  for (const folder of ["browser-capture-studio", "components", "library", "review", "studio", "ui"]) {
    for (const file of await readdir(path.join(root, folder), { recursive: true })) {
      if (!file.endsWith(".tsx") || file === "timeline.tsx") continue;
      expect(await readFile(path.join(root, folder, file), "utf8"), `${folder}/${file}`).not.toMatch(/\bsky-\d/);
    }
  }
});
