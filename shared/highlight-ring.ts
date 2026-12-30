import { TOURKIT_LIGHT_TOKENS } from "./tokens";

/**
 * The one highlight Tourkit draws around the control a step is about: the live
 * player's ring, the captured page's target ring, the screenshot marker and
 * the live guide all use it. The fallback colour covers a page that has not
 * loaded the tokens.
 */
export const HIGHLIGHT_RING_CLASS = "tourkit-ring";

/** Space between the control and the ring's outer edge, in pixels. */
export const HIGHLIGHT_RING_PADDING = 6;

const ring = `var(--tourkit-ring, ${TOURKIT_LIGHT_TOKENS["--tourkit-ring"]})`;
const tint = (percent: number) => `color-mix(in srgb, ${ring} ${percent}%, transparent)`;
const glow = (spread: number, edge: number, blur: number, halo: number) =>
  `0 0 0 ${spread}px ${tint(edge)}, 0 0 ${blur}px ${tint(halo)}`;

/** Look only; the caller places the element. Pair with HIGHLIGHT_RING_CLASS and HIGHLIGHT_RING_CSS. */
export const HIGHLIGHT_RING_STYLE = {
  boxSizing: "border-box",
  border: `3px solid ${ring}`,
  borderRadius: "10px",
  boxShadow: glow(4, 30, 24, 70),
  animation: "tourkit-glow 1.4s ease-in-out infinite",
  pointerEvents: "none",
} as const;

/** The fill Watch adds inside the ring when the page is not dimmed. */
export const HIGHLIGHT_RING_FILL = tint(12);

/** The pulse, and its removal for people who ask for reduced motion. */
export const HIGHLIGHT_RING_CSS = `
@keyframes tourkit-glow {
  0%, 100% { box-shadow: ${glow(4, 30, 18, 55)}; }
  50% { box-shadow: ${glow(8, 16, 34, 80)}; }
}
@media (prefers-reduced-motion: reduce) {
  .${HIGHLIGHT_RING_CLASS} { animation: none !important; transition: opacity 0ms !important; }
}
`;
