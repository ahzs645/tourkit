/**
 * The one definition of Tourkit's colours. Every screen reads these custom
 * properties: the player, tips, library, Studio, review, Capture Studio, their
 * dialogs and menus, and the standalone player. A host sets them once, on
 * `:root`, and everything follows.
 *
 * `accent` colours controls and progress, and its hover and soft shades are
 * made from it. `ring` marks the control a step is about; it stays distinct
 * from `accent` so a highlight never looks like a button of the host's.
 * `question` marks questions, which must not read as a link or a status.
 *
 * `--tourkit-primary`, `--tourkit-primary-hover` and `--tourkit-primary-ink`
 * have no default here. They colour filled buttons for a host whose buttons
 * differ from its links; without them buttons use the accent.
 *
 * ui/tokens.css is this table as a stylesheet, and ui/theme.css gives it to
 * Tailwind as `tk-*` colours. shared/tokens.test.ts fails when they differ.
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
  "--tourkit-accent-hover": "color-mix(in srgb, var(--tourkit-accent) 82%, black)",
  "--tourkit-accent-soft": "color-mix(in srgb, var(--tourkit-accent) 8%, var(--tourkit-bg))",
  "--tourkit-accent-ink": "#ffffff",
  "--tourkit-ring": "#facc15",
  "--tourkit-success": "#047857",
  "--tourkit-success-soft": "#ecfdf5",
  "--tourkit-warning": "#92400e",
  "--tourkit-warning-soft": "#fffbeb",
  "--tourkit-danger": "#b91c1c",
  "--tourkit-danger-soft": "#fef2f2",
  "--tourkit-question": "#6d28d9",
  "--tourkit-question-soft": "color-mix(in srgb, var(--tourkit-question) 9%, var(--tourkit-bg))",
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
  "--tourkit-accent-hover": "color-mix(in srgb, var(--tourkit-accent) 65%, white)",
  "--tourkit-accent-soft": "color-mix(in srgb, var(--tourkit-accent) 18%, var(--tourkit-bg))",
  "--tourkit-accent-ink": "#0f172a",
  "--tourkit-ring": "#facc15",
  "--tourkit-success": "#34d399",
  "--tourkit-success-soft": "#022c22",
  "--tourkit-warning": "#fcd34d",
  "--tourkit-warning-soft": "#451a03",
  "--tourkit-danger": "#f87171",
  "--tourkit-danger-soft": "#450a0a",
  "--tourkit-question": "#c4b5fd",
  "--tourkit-question-soft": "color-mix(in srgb, var(--tourkit-question) 20%, var(--tourkit-bg))",
};

const declarations = (tokens: Readonly<Record<string, string>>) =>
  Object.entries(tokens).map(([name, value]) => `  ${name}: ${value};`).join("\n");

/**
 * The defaults. They sit on the page's root, not on Tourkit's own elements, so
 * a value set on `:root` or on any wrapper is inherited. Zero specificity and
 * Tailwind's first layer let a host rule win from any layer, in any order.
 */
export const TOURKIT_TOKENS_CSS = `@layer theme {
:where(:root) {
${declarations(TOURKIT_LIGHT_TOKENS)}
}
:where(.dark) {
${declarations(TOURKIT_DARK_TOKENS)}
}
}
`;
