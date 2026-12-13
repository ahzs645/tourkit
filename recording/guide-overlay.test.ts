// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { tutorialScreenshotCacheKey } from "../components/tutorial-export-runner";
import { createTutorialRecordingDraft, insertDraftStep } from "./draft";
import { guidePointer } from "./guide-overlay";

describe("reading export annotations", () => {
  it("places the badge inside the frame and points at the control from outside", () => {
    for (const [x, y] of [[1, 1], [772, 1], [1, 568], [772, 568]]) {
      const rect = new DOMRect(x, y, 25, 25);
      const pointer = guidePointer(rect, 800, 600, true, 20)!;
      expect(pointer.centre.x).toBeGreaterThanOrEqual(20);
      expect(pointer.centre.x).toBeLessThanOrEqual(780);
      expect(pointer.centre.y).toBeGreaterThanOrEqual(20);
      expect(pointer.centre.y).toBeLessThanOrEqual(580);
      expect(pointer.tip.x < rect.left || pointer.tip.x > rect.right).toBe(true);
    }
    expect(guidePointer(new DOMRect(0, 0, 800, 600), 800, 600, true, 20)).toBeUndefined();
  });

  it("does not reuse captures with a different timing, marker, number or focus area", () => {
    const draft = insertDraftStep(createTutorialRecordingDraft({ title: "Review" }), null);
    const options = { highlightStyle: "box", numberScreenshots: false, screenshotTiming: "after" } as const;
    const key = () => tutorialScreenshotCacheKey({ draft }, "step", options);
    const before = key();
    expect(tutorialScreenshotCacheKey({ draft }, "step")).toBe(before);
    expect(tutorialScreenshotCacheKey({ draft }, "step", { ...options, highlightStyle: "both" })).not.toBe(before);
    expect(tutorialScreenshotCacheKey({ draft }, "step", { ...options, screenshotTiming: "before" })).not.toBe(before);
    expect(tutorialScreenshotCacheKey({ draft }, "step", { ...options, numberScreenshots: true })).not.toBe(before);
    draft.steps[0].contentKind = "note";
    expect(key()).not.toBe(before);
  });
});
