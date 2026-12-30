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

it.each(["browser-capture-studio/capture-studio.css", "browser-capture-studio/path-map.css", "apps/recorder-extension/ui.css"])("takes every colour in %s from the Tourkit tokens", async (file) => {
  const css = await readFile(path.join(root, file), "utf8");
  expect(colourLiterals(css)).toEqual([]);
  const defined = await readFile(path.join(root, "ui/tokens.css"), "utf8");
  // One with a fallback, var(--tourkit-primary, ...), is the host's to set and has no default.
  for (const [, token] of css.matchAll(/var\((--tourkit-[-\w]+)\)/g)) expect(defined, token).toContain(`${token}:`);
});

const PALETTE = /(?:^|[\s"'`:])((?:bg|text|border|ring|ring-offset|fill|stroke|from|via|to|divide|placeholder|outline|decoration|caret|shadow|accent)(?:-[tblrxyse])?-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|brand|success|warning|danger|info)-\d+)(?:\/\d+)?)(?=[\s"'`]|$)/g;
/** Colours that stay put whatever the theme: they sit on a colour somebody else chose. */
const FIXED: Record<string, readonly string[]> = {
  "ui/dialog-shell.tsx": ["bg-black"],
  "review/ReviewFeedbackLayer.tsx": ["text-white", "border-white"],
  "review/ReviewFeedbackPanel.tsx": ["text-white"],
  "review/ReviewInboxDrawer.tsx": ["text-white"],
  "review/ReviewItemCard.tsx": ["text-white"],
  "studio/tutorial-studio.tsx": ["bg-white"],
};

it("recognises a palette class", () => {
  const found = [...`"bg-white dark:hover:text-slate-200/50 bg-tk-bg" before:bg-brand-500`.matchAll(PALETTE)].map(([, name]) => name);
  expect(found).toEqual(["bg-white", "text-slate-200/50", "bg-brand-500"]);
});

it("takes every class colour from the Tourkit tokens", async () => {
  const raw: string[] = [];
  for (const folder of ["browser-capture-studio", "components", "library", "player", "review", "studio", "tips", "ui"]) {
    for (const file of await readdir(path.join(root, folder), { recursive: true })) {
      // The chapters of a timeline are told apart by hue.
      if (!/\.tsx?$/.test(file) || /\.test\./.test(file) || file === "timeline.tsx") continue;
      const name = `${folder}/${file.replaceAll("\\", "/")}`;
      for (const [, colour] of (await readFile(path.join(root, folder, file), "utf8")).matchAll(PALETTE)) {
        if (!FIXED[name]?.some((fixed) => colour!.split("/")[0] === fixed)) raw.push(`${name}: ${colour}`);
      }
    }
  }
  expect(raw).toEqual([]);
});
