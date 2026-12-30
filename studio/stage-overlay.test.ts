// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TutorialFocusHighlightsSchema, TutorialManifestSchema } from "../core/schema";
import { runTutorialExport } from "../components/tutorial-export-runner";
import { DEFAULT_TUTORIAL_EXPORT_OPTIONS } from "../export/options";
import { NEUTRAL_TUTORIAL_DOM_POLICY, type TutorialDomPolicy } from "../player/dom-policy";
import type { captureMissingTutorialScreenshots } from "../recording/capture-all";
import { syncStageOverlay } from "./stage-overlay";

const capture = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("../recording/capture-all", () => ({ captureMissingTutorialScreenshots: capture.run }));

const DESKTOP: TutorialDomPolicy = { ...NEUTRAL_TUTORIAL_DOM_POLICY, floatingWindowSelector: ".app-window" };
const frame = { contentDocument: document } as HTMLIFrameElement;
const ringLeft = () => document.querySelector<HTMLElement>("[data-studio-ring]")?.style.left;

// The page and its foreground window both draw the control; only the host's
// policy says which one a learner can reach.
beforeEach(() => {
  document.body.innerHTML = `<button data-tutorial-id="save">Page</button>
    <section class="app-window"><button id="front" data-tutorial-id="save">Window</button></section>`;
  for (const [index, element] of [...document.querySelectorAll<HTMLElement>("section, button")].entries()) {
    element.getBoundingClientRect = () => new DOMRect(100 * (index + 1), 50, 80, 30);
    element.getClientRects = () => [element.getBoundingClientRect()] as unknown as DOMRectList;
  }
});
afterEach(() => { document.body.replaceChildren(); capture.run.mockReset(); });

describe("the host's DOM policy outside the player", () => {
  it("chooses the Studio overlay's markers, ring and focus areas", () => {
    const highlights = TutorialFocusHighlightsSchema.parse([{ id: "a", target: { kind: "element", anchor: "save" }, style: "box" }]);
    const steps = [{ index: 0, title: "Save", body: "Save it.", anchorId: "save", focused: true, pointer: false, highlights }];
    const options = { highlight: true, markers: true, card: false };
    expect(syncStageOverlay(frame, steps, options)).toEqual({ markers: 0, focusedFound: false });
    expect(syncStageOverlay(frame, steps, options, DESKTOP)).toEqual({ markers: 1, focusedFound: true });
    expect(ringLeft()).toBe("296px");
    expect(document.querySelectorAll("[data-tutorial-focus]")).toHaveLength(1);
  });

  it("reaches the marks and crop of screenshots taken for an export", async () => {
    const manifest = TutorialManifestSchema.parse({
      schemaVersion: 1, id: "save", title: "Save", launch: { path: "/", fixture: "demo" },
      chapters: [{ id: "one", title: "One", steps: [{ id: "step", anchor: { id: "save" }, action: { id: "demo.save" }, overlay: { title: "Save", body: "Save it." } }] }],
    });
    const seen: unknown[] = [];
    capture.run.mockImplementation(async (_source, { drawOverlay, focus }: Parameters<typeof captureMissingTutorialScreenshots>[1]) => {
      const step = { index: 0, title: "Save", body: "Save it.", anchorId: "save" };
      drawOverlay(frame, step);
      seen.push([ringLeft(), focus?.(document, step).map((element) => element.id)]);
      document.getElementById("tourkit-stage-overlay")?.remove();
    });
    const run = (environment?: Parameters<typeof runTutorialExport>[0]["environment"]) => runTutorialExport({
      environment, source: { manifest }, format: "html", options: { ...DEFAULT_TUTORIAL_EXPORT_OPTIONS, includeScreenshots: true },
      cache: new Map(), signal: new AbortController().signal, onProgress: () => {},
    });
    // The stand-in takes no pictures, so each export then stops for the missing one.
    await expect(run()).rejects.toThrow("no screenshot");
    await expect(run({ domPolicy: DESKTOP })).rejects.toThrow("no screenshot");
    expect(seen).toEqual([[undefined, []], ["296px", ["front", "front"]]]);
  });
});
