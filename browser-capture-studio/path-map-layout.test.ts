import { expect, it } from "vitest";
import { pathMap } from "../browser-capture/path-map";
import { createWrittenLesson } from "../browser-capture/scene";
import { updateCaptureStep } from "./model";
import type { BrowserCapturePackage } from "../browser-capture/types";
import { parseOutline } from "../shared/outline";
import { layoutKey, layoutPaths, linePath, neighbour, STEP_HEIGHT, STEP_WIDTH, type PathLayout } from "./path-map-layout";

const lesson = (text: string) => createWrittenLesson(parseOutline(text));
const quiz = () => lesson(["1. Open", "2. Pick", "   [x] Right", "   [ ] Wrong | Look again.", "   [ ] Worse | Look again.", "3. Done"].join("\n"));
const layoutOf = (capture: BrowserCapturePackage) => layoutPaths(pathMap(capture));
const overlaps = ({ at }: PathLayout) => {
  const places = [...at.values()];
  return places.some((a, index) => places.slice(index + 1).some((b) => Math.abs(a.x - b.x) < STEP_WIDTH && Math.abs(a.y - b.y) < STEP_HEIGHT));
};

it("puts every step below the ones that lead to it, and none on top of another", () => {
  const capture = quiz();
  const layout = layoutOf(capture);
  expect(layout.at.size).toBe(5);
  expect(overlaps(layout)).toBe(false);
  for (const line of layout.lines) if (!line.loop) {
    expect(layout.at.get(line.to)!.y).toBeGreaterThanOrEqual(layout.at.get(line.from)!.y + STEP_HEIGHT);
    expect(linePath(line.points)).toMatch(/^M[\d.]+ [\d.]+/);
  }
  expect(layout.lines.filter((line) => line.loop)).toHaveLength(2);
  expect(layout.lines.map((line) => line.label).filter(Boolean)).toEqual(["Right", "Wrong", "Worse"]);
});

it("runs the way through a long lesson in a straight line", () => {
  const capture = lesson(Array.from({ length: 12 }, (_, index) => index % 3 ? `${index + 1}. Step` : `${index + 1}. Pick\n   [x] Right\n   [ ] Wrong | Look again.`).join("\n"));
  const { at } = layoutOf(capture);
  expect(new Set(capture.steps.filter((step) => step.scene!.kind !== "feedback").map((step) => at.get(step.id)!.x))).toEqual(new Set([0]));
});

it("draws answers that go the same way as one line", () => {
  const capture = quiz();
  const pick = capture.steps[1]!;
  const same = updateCaptureStep(capture, pick.id, { links: pick.links!.map((link) => ({ ...link, stepId: capture.steps[2]!.id })) });
  expect(layoutOf(same).lines.filter((line) => line.from === pick.id).map((line) => line.label)).toEqual(["Right", "Wrong / Worse"]);
});

it("keeps steps that are not on a path beside the map", () => {
  const capture = quiz();
  const layout = layoutOf(updateCaptureStep(capture, capture.steps[0]!.id, { finishOnSuccess: true }));
  expect(layout.at.size).toBe(5);
  expect(overlaps(layout)).toBe(false);
  expect(layout.loose!.x).toBeGreaterThan(STEP_WIDTH);
});

it("arranges again when a path changes, not when text does", () => {
  const capture = quiz();
  const key = layoutKey(pathMap(capture));
  expect(layoutKey(pathMap(updateCaptureStep(capture, capture.steps[0]!.id, { title: "Open the page" })))).toBe(key);
  expect(layoutKey(pathMap(updateCaptureStep(capture, capture.steps[0]!.id, { nextStepId: capture.steps[4]!.id })))).not.toBe(key);
});

it("moves between steps with the arrow keys", () => {
  const capture = quiz();
  const layout = layoutOf(capture);
  const [open, pick, , , done] = capture.steps.map((step) => step.id);
  expect(neighbour(layout, open!, "ArrowDown")).toBe(pick);
  expect(neighbour(layout, pick!, "ArrowDown")).toBe(done);
  expect(neighbour(layout, done!, "ArrowUp")).toBe(pick);
  expect(neighbour(layout, open!, "ArrowUp")).toBeUndefined();
  expect(neighbour(layout, open!, "Enter")).toBeUndefined();
  const beside = ["ArrowLeft", "ArrowRight"].map((key) => neighbour(layout, done!, key)).filter(Boolean);
  expect(beside.length).toBeGreaterThan(0);
});

it("shows a lesson that is too long to arrange as one column", () => {
  const capture = lesson("1. One");
  const long = { ...capture, steps: Array.from({ length: 2_000 }, (_, index) => ({ ...capture.steps[0]!, id: `s${index}` })) };
  const layout = layoutOf(long);
  expect(layout.at.get("s1999")!.y).toBeGreaterThan(200_000);
  expect(new Set([...layout.at.values()].map((point) => point.x)).size).toBe(1);
});
