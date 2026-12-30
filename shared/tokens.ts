/**
 * The one definition of Tourkit's colours. The player, tips, Capture Studio
 * and the standalone player all read these custom properties, so a host themes
 * every surface by setting them once.
 *
 * `accent` colours controls and progress. `ring` marks the control a step is
 * about; it stays distinct from `accent` so a highlight never looks like a
 * button of the host's.
 *
 * ui/tokens.css is this table as a stylesheet, for surfaces styled by CSS
 * files. shared/tokens.test.ts fails when the two differ.
 */
export const TOURKIT_LIGHT_TOKENS = {
  "--tourkit-bg": "#ffffff",
  "--tourkit-bg-2": "#f8fafc",
  "--tourkit-ink": "#0f172a",
  "--tourkit-ink-2": "#334155",
  "--tourkit-ink-3": "#64748b",
  "--tourkit-line": "#cbd5e1",
  "--tourkit-line-soft": "#e2e8f0",
  "--tourkit-track": "#e2e8f0",
  "--tourkit-accent": "#2563eb",
  "--tourkit-accent-hover": "#1d4ed8",
  "--tourkit-accent-soft": "#eff6ff",
  "--tourkit-accent-ink": "#ffffff",
  "--tourkit-ring": "#facc15",
  "--tourkit-success": "#047857",
  "--tourkit-success-soft": "#ecfdf5",
  "--tourkit-warning": "#92400e",
  "--tourkit-warning-soft": "#fffbeb",
  "--tourkit-danger": "#b91c1c",
  "--tourkit-danger-soft": "#fef2f2",
} as const;

export type TourkitToken = keyof typeof TOURKIT_LIGHT_TOKENS;

export const TOURKIT_DARK_TOKENS: Readonly<Record<TourkitToken, string>> = {
  "--tourkit-bg": "#0f172a",
  "--tourkit-bg-2": "#020617",
  "--tourkit-ink": "#e2e8f0",
  "--tourkit-ink-2": "#cbd5e1",
  "--tourkit-ink-3": "#94a3b8",
  "--tourkit-line": "#475569",
  "--tourkit-line-soft": "#334155",
  "--tourkit-track": "#1e293b",
  "--tourkit-accent": "#60a5fa",
  "--tourkit-accent-hover": "#93c5fd",
  "--tourkit-accent-soft": "#172554",
  "--tourkit-accent-ink": "#0f172a",
  "--tourkit-ring": "#facc15",
  "--tourkit-success": "#34d399",
  "--tourkit-success-soft": "#022c22",
  "--tourkit-warning": "#fcd34d",
  "--tourkit-warning-soft": "#451a03",
  "--tourkit-danger": "#f87171",
  "--tourkit-danger-soft": "#450a0a",
};

const declarations = (tokens: Readonly<Record<string, string>>) =>
  Object.entries(tokens).map(([name, value]) => `  ${name}: ${value};`).join("\n");

/**
 * Zero-specificity defaults for `selector`: a host rule on the same element
 * replaces any of them, whatever its stylesheet order. Dark values apply under
 * a `.dark` ancestor, or on an element that is itself `.dark`.
 */
export function tourkitTokensCss(selector: string): string {
  return `:where(${selector}) {\n${declarations(TOURKIT_LIGHT_TOKENS)}\n}\n`
    + `:where(.dark) :where(${selector}), :where(.dark):where(${selector}) {\n${declarations(TOURKIT_DARK_TOKENS)}\n}\n`;
}

/** Elements that carry the tokens in stylesheet-styled surfaces (ui/tokens.css). */
export const TOURKIT_TOKEN_ROOTS = ".tourkit-root, .tk-capture";
