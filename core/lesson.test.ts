import { describe, expect, it } from "vitest";
import { browserCaptureLesson } from "../browser-capture/lesson";
import type { BrowserCapturePackage, BrowserCaptureStep } from "../browser-capture/types";
import { tutorialManifestLesson } from "./lesson";
import { deriveTutorialLessonRevision, tutorialLessonRevision, tutorialLessonStepIds } from "./lesson-revision";
import { parseTutorialManifest } from "./schema";
import type { TutorialScreenshot } from "./screenshot";

const redacted: TutorialScreenshot = {
  format: "png", width: 1, height: 1, alt: "Orders", dataUrl: "data:image/png;base64,cHVibGlzaGVk",
  sourceDataUrl: "data:image/png;base64,b3JpZ2luYWw=", sourceWidth: 2, sourceHeight: 2,
} as TutorialScreenshot;

function capture(steps: Partial<BrowserCaptureStep>[], entryStepId?: string): BrowserCapturePackage {
  return {
    format: "tourkit-browser-capture", version: 1, id: "supplier-site", title: "Order from the supplier",
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", engine: { name: "rrweb", version: "2" },
    viewport: { width: 800, height: 600 }, privacy: { mode: "reviewed" }, events: [], warnings: [],
    ...(entryStepId ? { manifest: { mode: "interface", requires: [], entryStepId } } : {}),
    steps: steps.map((step, index) => ({ id: `s${index + 1}`, title: `Step ${index + 1}`, instruction: "Do it.", atMs: 0, action: "click", ...step })),
  };
}

describe("shared lesson view", () => {
  it("reads an application lesson from its manifest", () => {
    const manifest = parseTutorialManifest({
      schemaVersion: 1, id: "orders", title: "Orders", description: "Create an order.", launch: { fixture: "empty" },
      chapters: [
        { id: "a", title: "A", steps: [{ id: "read", completion: "continue", overlay: { title: "Welcome", body: "Read this." } }] },
        { id: "b", title: "B", steps: [{ id: "press", title: "Create", action: { id: "order.create" }, overlay: { title: "Press Create", body: "Press it." } }] },
      ],
    });
    expect(tutorialManifestLesson(manifest)).toEqual({
      kind: "application", id: "orders", title: "Orders", description: "Create an order.",
      revision: tutorialLessonRevision(manifest), startStepId: "read",
      steps: [
        { id: "read", title: "Welcome", instructions: "Read this.", completion: "continue" },
        { id: "press", title: "Create", instructions: "Press it.", completion: "outcome" },
      ],
    });
    expect(tutorialManifestLesson({ ...manifest, revision: "authored" }).revision).toBe("authored");
  });

  it("reads a captured lesson's published steps, start and redacted screenshots", () => {
    const lesson = browserCaptureLesson(capture([
      { target: { nodeId: 4, label: "New order" }, screenshot: redacted },
      { disabled: true },
      { action: "continue" },
    ], "s3"));
    const { sourceDataUrl: _data, sourceWidth: _width, sourceHeight: _height, ...published } = redacted;
    expect(lesson).toEqual({
      kind: "capture", id: "supplier-site", title: "Order from the supplier",
      revision: deriveTutorialLessonRevision(["s1", "s3"]), startStepId: "s3",
      steps: [
        { id: "s1", title: "Step 1", instructions: "Do it.", targetLabel: "New order", screenshot: published, completion: "outcome" },
        { id: "s3", title: "Step 3", instructions: "Do it.", completion: "continue" },
      ],
    });
    expect(tutorialLessonStepIds(lesson)).toEqual(["s1", "s3"]);
    expect(browserCaptureLesson(capture([{ disabled: true }]))).toMatchObject({ steps: [], startStepId: undefined });
  });
});
