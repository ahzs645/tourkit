import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { TUTORIAL_SURFACE_CSS } from "../player/surface";
import { TOURKIT_DARK_TOKENS, TOURKIT_LIGHT_TOKENS, TOURKIT_TOKEN_ROOTS, tourkitTokensCss } from "./tokens";

const root = path.resolve(import.meta.dirname, "..");

it("keeps ui/tokens.css identical to the token table", async () => {
  const css = await readFile(path.join(root, "ui/tokens.css"), "utf8");
  expect(css.slice(css.indexOf("*/") + 2).trim()).toBe(tourkitTokensCss(TOURKIT_TOKEN_ROOTS).trim());
});

it("gives every token a dark value and hands the player the same table", () => {
  expect(Object.keys(TOURKIT_DARK_TOKENS)).toEqual(Object.keys(TOURKIT_LIGHT_TOKENS));
  for (const [name, value] of Object.entries(TOURKIT_LIGHT_TOKENS)) expect(TUTORIAL_SURFACE_CSS).toContain(`${name}: ${value};`);
});

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

it.each([["light", TOURKIT_LIGHT_TOKENS], ["dark", TOURKIT_DARK_TOKENS]] as const)("keeps %s text readable (WCAG AA)", (_, tokens) => {
  for (const [ink, paper] of [
    ["ink", "bg"], ["ink-2", "bg"], ["ink-3", "bg"], ["accent", "bg"], ["accent-ink", "accent"], ["accent", "accent-soft"],
    ["success", "success-soft"], ["warning", "warning-soft"], ["danger", "danger-soft"],
  ] as const) expect(contrast(tokens[`--tourkit-${ink}`], tokens[`--tourkit-${paper}`]), `${ink} on ${paper}`).toBeGreaterThanOrEqual(4.5);
});
