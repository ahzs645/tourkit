import { clockLabel } from "../shared/captions";
import type { TutorialScreenshot } from "../core/screenshot";
import type { OutlineStep } from "../shared/outline";
import { insertOutline } from "./scene";
import type { BrowserCaptureClip, BrowserCaptureMedia, BrowserCapturePackage, BrowserCaptureStep } from "./types";

/** Base64 adds a third, and the package has to stay under its own limit. */
export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;

export const stepClip = (capture: BrowserCapturePackage, step: BrowserCaptureStep | undefined): { clip: BrowserCaptureClip; media: BrowserCaptureMedia } | undefined => {
  const media = step?.clip && capture.media?.find((item) => item.id === step.clip!.mediaId);
  return media && step.clip ? { clip: step.clip, media } : undefined;
};

/** What to publish: a video that no step plays any more stays behind. */
export function withoutUnusedMedia(capture: BrowserCapturePackage): BrowserCapturePackage {
  const used = new Set(capture.steps.map((step) => step.clip?.mediaId));
  if (!capture.media || capture.media.every((item) => used.has(item.id))) return capture;
  const { media, ...rest } = capture;
  const kept = media.filter((item) => used.has(item.id));
  return kept.length ? { ...rest, media: kept } : rest;
}

/** A place where the video stops for the learner. */
export interface VideoStop {
  atMs: number;
  step: OutlineStep;
  /** The picture on screen at that moment, for reading guides. */
  screenshot?: TutorialScreenshot;
}

/** Steps that play the video from one stop to the next, and then to its end. */
export function insertVideoSteps(capture: BrowserCapturePackage, media: BrowserCaptureMedia, stops: readonly VideoStop[], afterId?: string): { capture: BrowserCapturePackage; firstId: string } {
  const ordered = [...stops].sort((a, b) => a.atMs - b.atMs);
  if (ordered.some((stop, index) => stop.atMs <= (ordered[index - 1]?.atMs ?? 0) || stop.atMs > media.durationMs)) throw new Error("Each stop needs its own moment, after the start of the video.");
  const last = ordered.at(-1)?.atMs ?? 0;
  // Less than a second is the end of a gesture, not something to watch.
  const parts: VideoStop[] = media.durationMs - last > 1_000 || !ordered.length ? [...ordered, { atMs: media.durationMs, step: { title: ordered.length ? "End of the video" : "After the video", instruction: "" } }] : ordered;
  const before = new Set(capture.steps.map((step) => step.id));
  const { capture: next, firstId } = insertOutline(capture, parts.map((part) => part.step), afterId);
  let index = 0;
  return { firstId, capture: {
    ...next, media: [...(capture.media ?? []).filter((item) => item.id !== media.id), media], privacy: { ...next.privacy, mode: "unreviewed" },
    steps: next.steps.map((step) => {
      if (before.has(step.id) || step.scene?.kind === "feedback") return step;
      const part = parts[index]!, startMs = parts[index - 1]?.atMs ?? 0;
      index++;
      return { ...step, clip: { mediaId: media.id, startMs, endMs: part.atMs }, ...(part.screenshot ? { screenshot: part.screenshot } : {}) };
    }),
  } };
}

export const clipLabel = ({ startMs, endMs }: BrowserCaptureClip): string => `${clockLabel(startMs)}–${clockLabel(endMs)}`;
