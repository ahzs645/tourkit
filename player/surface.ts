import { tourkitTokensCss } from "../shared/tokens";

/**
 * Shared look for every tutorial surface — the step card inside driver's
 * popover and the standalone player cards (paused, resume prompt). Colors are
 * CSS variables so the surfaces follow the app's class-based dark mode; inline
 * styles reference the variables instead of hard-coding light values.
 */
export const TUTORIAL_SURFACE_CLASS = "tourkit-surface";

/**
 * Spread onto every tutorial card root. Besides the shared styling class, the
 * data attribute is the contract dialog focus traps use (see
 * components/ui/dialog-shell.tsx) to include the card's controls in their Tab
 * cycle — without it, keyboard users cannot reach the tutorial while a modal
 * is open.
 */
export const TUTORIAL_SURFACE_PROPS = {
  className: TUTORIAL_SURFACE_CLASS,
  "data-tutorial-surface": "",
} as const;

export const TUTORIAL_SURFACE_CSS = tourkitTokensCss(`.tourkit-popover, .${TUTORIAL_SURFACE_CLASS}, .tourkit-overlay`);
