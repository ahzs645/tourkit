import type { TutorialMode } from "./schema";

/**
 * What every Tourkit surface calls the two playback modes. The manifest keeps
 * its own values (`practice`, `autoplay`); people only ever read these words.
 */
export const TUTORIAL_MODE_LABELS = {
  practice: "Practice",
  autoplay: "Watch",
} as const satisfies Record<TutorialMode, string>;

/** Mode choices for a select or segmented control, in display order. */
export const TUTORIAL_MODE_OPTIONS = [
  { value: "practice", label: TUTORIAL_MODE_LABELS.practice },
  { value: "autoplay", label: TUTORIAL_MODE_LABELS.autoplay },
] as const satisfies ReadonlyArray<{ value: TutorialMode; label: string }>;
