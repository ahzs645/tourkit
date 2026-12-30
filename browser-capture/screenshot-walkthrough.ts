import { z } from "zod";
import { publishedScreenshot, TutorialScreenshotSchema } from "../core/screenshot";
import { captureLanguages, capturePlayerStrings, translateBrowserCapture } from "./translation";
import { DEFAULT_BROWSER_CAPTURE_LIMITS, type BrowserCaptureHotspot, type BrowserCaptureImagePoint, type BrowserCapturePackage, type BrowserCaptureStep } from "./types";

export const browserCaptureImagePointSchema = z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
const stepId = z.string().min(1).max(160);
const hotspots = z.array(z.strictObject({ id: stepId, point: browserCaptureImagePointSchema, label: z.string().min(1).max(160), destination: stepId.nullable().optional() }))
  .max(20).refine((items) => new Set(items.map((item) => item.id)).size === items.length, "Hotspot IDs must be unique.");
const screenshotView = {
  hotspot: browserCaptureImagePointSchema.optional(),
  hotspots: hotspots.optional(),
  zoom: z.number().min(1).max(4).optional(),
  focus: browserCaptureImagePointSchema.optional(),
};

const screenshotWalkthroughSchema = z.strictObject({
  version: z.literal(1),
  title: z.string().min(1).max(300),
  /** BCP 47 tag, with the player's own words in that language. */
  language: z.string().max(40).optional(),
  words: z.record(z.string(), z.string()).optional(),
  frames: z.record(z.string(), TutorialScreenshotSchema.transform(publishedScreenshot)),
  steps: z.array(z.strictObject({
    id: stepId.optional(), title: z.string().min(1).max(300), instruction: z.string().max(20_000),
    frameId: z.string().optional(), ...screenshotView,
  })).min(1).max(DEFAULT_BROWSER_CAPTURE_LIMITS.maxSteps),
}).refine(({ steps, frames }) => steps.every(({ frameId }) => frameId === undefined || Object.hasOwn(frames, frameId)), "A screenshot step references a missing frame.");

export type ScreenshotWalkthrough = z.infer<typeof screenshotWalkthroughSchema>;
export const parseScreenshotWalkthrough = (input: unknown): ScreenshotWalkthrough => screenshotWalkthroughSchema.parse(input);
export const screenshotGuideSchema = z.strictObject({ frameStepId: z.string().min(1).max(160), ...screenshotView });

export function screenshotHotspots(step: { title: string; hotspot?: BrowserCaptureImagePoint; hotspots?: BrowserCaptureHotspot[] }): BrowserCaptureHotspot[] {
  return step.hotspots ?? (step.hotspot ? [{ id: "recorded-click", point: step.hotspot, label: step.title.slice(0, 160) }] : []);
}

/** For old recordings prefer the step's own screenshot. A closely related
 * preceding frame can illustrate a missing step without inventing a hotspot. */
export function screenshotFrameForStep(capture: BrowserCapturePackage, step: BrowserCaptureStep): BrowserCaptureStep | undefined {
  const chosen = capture.steps.find(({ id }) => id === step.screenshotGuide?.frameStepId);
  if (chosen?.screenshot) return chosen;
  if (step.screenshot) return step;
  let preceding: BrowserCaptureStep | undefined;
  for (const candidate of capture.steps) {
    if (!candidate.screenshot || candidate.sourceDocumentId !== step.sourceDocumentId) continue;
    const time = candidate.screenshotAtMs ?? candidate.afterMs ?? candidate.atMs;
    if (time <= step.atMs && (!preceding || time > (preceding.screenshotAtMs ?? preceding.afterMs ?? preceding.atMs))) preceding = candidate;
  }
  return preceding;
}

/** The screenshot edition contains the published pixels and learner copy only, in one language. */
export function createScreenshotWalkthrough(source: BrowserCapturePackage, language = captureLanguages(source)[0]!): ScreenshotWalkthrough {
  const capture = translateBrowserCapture(source, language);
  const words = capturePlayerStrings(source, language);
  const frames: ScreenshotWalkthrough["frames"] = Object.create(null);
  const published = capture.steps.filter((step) => !step.disabled);
  const publishedIds = new Set(published.map((step) => step.id));
  const steps = published.map((step) => {
    const frame = screenshotFrameForStep(capture, step);
    const guide = step.screenshotGuide;
    const copy = { id: step.id, title: step.title, instruction: step.instruction };
    if (!frame?.screenshot) return copy;
    if (!Object.hasOwn(frames, frame.id)) frames[frame.id] = publishedScreenshot(frame.screenshot);
    if (!guide || frame.id !== guide.frameStepId) return { ...copy, frameId: frame.id };
    const publishedHotspots = guide.hotspots?.map((hotspot) => typeof hotspot.destination === "string" && !publishedIds.has(hotspot.destination) ? { ...hotspot, destination: undefined } : hotspot);
    return { ...copy, frameId: frame.id, hotspot: guide.hotspot, hotspots: publishedHotspots, zoom: guide.zoom, focus: guide.focus };
  });
  if (!Object.keys(frames).length) throw new Error("Attach a screenshot to at least one published step before exporting screenshot HTML.");
  return { version: 1, title: capture.title, ...(capture.language ? { language: capture.language } : {}), ...(words ? { words } : {}), steps, frames };
}
