import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { TUTORIAL_SURFACE_CSS } from "../player/surface";
import { TOURKIT_DARK_TOKENS, TOURKIT_LIGHT_TOKENS, TOURKIT_TOKENS_CSS } from "./tokens";

const root = path.resolve(import.meta.dirname, "..");

it("keeps ui/tokens.css identical to the token table", async () => {
  const css = await readFile(path.join(root, "ui/tokens.css"), "utf8");
  expect(css.slice(css.indexOf("*/") + 2).trim()).toBe(TOURKIT_TOKENS_CSS.trim());
});

it("gives every token a dark value and hands the player the same table", () => {
  expect(Object.keys(TOURKIT_DARK_TOKENS)).toEqual(Object.keys(TOURKIT_LIGHT_TOKENS));
  for (const [name, value] of Object.entries(TOURKIT_LIGHT_TOKENS)) expect(TUTORIAL_SURFACE_CSS).toContain(`${name}: ${value};`);
});

it("gives Tailwind a class for every token", async () => {
  const css = await readFile(path.join(root, "ui/theme.css"), "utf8");
  // The ring is drawn by highlight-ring.ts and has no class.
  for (const name of Object.keys(TOURKIT_LIGHT_TOKENS).filter((name) => name !== "--tourkit-ring")) {
    expect(css).toMatch(new RegExp(`--color-tk-${name.slice("--tourkit-".length)}: var\\(${name}\\);`));
  }
});

/** The value as a hex colour, with the mixes worked out as a browser does. */
const resolve = (tokens: Readonly<Record<string, string>>, value: string): string => {
  const mix = /^color-mix\(in srgb, (.+) (\d+)%, (.+)\)$/.exec(value);
  if (!mix) return value.startsWith("var(") ? resolve(tokens, tokens[value.slice(4, -1)]!) : ({ black: "#000000", white: "#ffffff" }[value] ?? value);
  const [first, second] = [mix[1]!, mix[3]!].map((part) => [1, 3, 5].map((at) => parseInt(resolve(tokens, part).slice(at, at + 2), 16)));
  const share = Number(mix[2]) / 100;
  return `#${first!.map((part, at) => Math.round(part * share + second![at]! * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
};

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
    ["ink", "bg"], ["ink-2", "bg"], ["ink-3", "bg"], ["accent", "bg"], ["ink-3", "bg-2"], ["accent-ink", "accent"], ["accent-ink", "accent-hover"], ["accent", "accent-soft"],
    ["bg", "danger"], ["bg", "success"],
    ["success", "success-soft"], ["warning", "warning-soft"], ["danger", "danger-soft"], ["question", "question-soft"], ["ink-2", "track"],
  ] as const) expect(contrast(resolve(tokens, tokens[`--tourkit-${ink}`]), resolve(tokens, tokens[`--tourkit-${paper}`])), `${ink} on ${paper}`).toBeGreaterThanOrEqual(4.5);
});
