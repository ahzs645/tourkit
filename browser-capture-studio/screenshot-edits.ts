import { screenshotHotspots } from "../browser-capture/screenshot-walkthrough";
import type { BrowserCaptureImagePoint, BrowserCapturePackage } from "../browser-capture/types";
import { readingScreenshot, type TutorialScreenshot } from "../core/screenshot";
import type { ScreenshotCrop } from "../studio/screenshot-editor-helpers";

function cropPoint(point: BrowserCaptureImagePoint, image: TutorialScreenshot, crop: ScreenshotCrop) {
  return { x: (point.x * image.width - crop.x) / crop.width, y: (point.y * image.height - crop.y) / crop.height };
}

export function screenshotCropConflicts(capture: BrowserCapturePackage, frameId: string, image: TutorialScreenshot, crop: ScreenshotCrop) {
  return capture.steps.flatMap((step) => {
    const guide = step.screenshotGuide;
    if (guide?.frameStepId !== frameId) return [];
    return screenshotHotspots({ title: step.title, ...guide }).filter(({ point }) => {
      const { x, y } = cropPoint(point, image, crop);
      return x < -1e-9 || x > 1 + 1e-9 || y < -1e-9 || y > 1 + 1e-9;
    }).map(({ label }) => ({ step: step.title, label }));
  });
}

export function saveScreenshotMarkup(capture: BrowserCapturePackage, frameId: string, original: TutorialScreenshot,
  image: TutorialScreenshot, crop?: ScreenshotCrop): BrowserCapturePackage {
  const frame = capture.steps.find((step) => step.id === frameId);
  if (frame?.screenshot?.dataUrl !== original.dataUrl) throw new Error("The screenshot changed while it was being edited.");
  if (crop && screenshotCropConflicts(capture, frameId, original, crop).length) throw new Error("Expand the crop to include its hotspots.");
  const remap = (point: BrowserCaptureImagePoint, area: ScreenshotCrop) => {
    const next = cropPoint(point, original, area);
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    return { x: clamp(next.x), y: clamp(next.y) };
  };
  const { provenance, caption: _caption, ...edited } = readingScreenshot(image);
  const { reviewedAt: _reviewed, ...provenanceWithoutReview } = provenance ?? {};
  const published: TutorialScreenshot = { ...edited, alt: frame.screenshot.alt,
    ...(frame.screenshot.caption !== undefined ? { caption: frame.screenshot.caption } : {}),
    ...(provenance ? { provenance: { ...provenanceWithoutReview, engine: provenance.engine, capturedAt: provenance.capturedAt } } : {}) };
  return { ...capture, updatedAt: new Date().toISOString(), privacy: { ...capture.privacy, mode: "unreviewed" },
    steps: capture.steps.map((step) => {
      const next = step.id === frameId ? { ...step, screenshot: published } : step;
      const guide = next.screenshotGuide;
      if (!crop || guide?.frameStepId !== frameId) return next;
      return { ...next, screenshotGuide: { ...guide,
        ...(guide.focus ? { focus: remap(guide.focus, crop) } : {}),
        ...(guide.hotspot ? { hotspot: remap(guide.hotspot, crop) } : {}),
        ...(guide.hotspots ? { hotspots: guide.hotspots.map((hotspot) => ({ ...hotspot, point: remap(hotspot.point, crop) })) } : {}),
      } };
    }) };
}
