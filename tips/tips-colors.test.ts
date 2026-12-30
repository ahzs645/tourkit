import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { TOURKIT_DARK_TOKENS, TOURKIT_LIGHT_TOKENS, type TourkitToken } from "../shared/tokens";

it("falls back to the shared colour table when only tips.css is loaded", async () => {
  const css = await readFile(path.join(import.meta.dirname, "tips.css"), "utf8");
  const rule = (selector: string) => css.slice(css.indexOf(`\n${selector} {`)).split("}")[0];
  for (const [selector, tokens] of [[".tourkit-tip", TOURKIT_LIGHT_TOKENS], [".dark .tourkit-tip", TOURKIT_DARK_TOKENS]] as const) {
    const used = [...rule(selector).matchAll(/--tourkit-tip-[\w-]+: var\((--tourkit-[\w-]+), (#\w+)\);/g)];
    expect(used).toHaveLength(6);
    for (const [, token, fallback] of used) expect(fallback, `${selector} ${token}`).toBe(tokens[token as TourkitToken]);
  }
});
