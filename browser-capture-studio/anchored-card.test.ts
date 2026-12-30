import { describe, expect, it } from "vitest";
import { placeCaptureCard, type CaptureAnchor } from "./anchored-card";

const area = { left: 16, top: 24, width: 1000, height: 600 };
const box = (left: number, top: number, width = 120, height = 40): CaptureAnchor => ({ left, top, width, height });
const covers = (card: { left: number; top: number; width: number }, target: CaptureAnchor, height = 200) =>
  card.left < target.left + target.width && card.left + card.width > target.left && card.top < target.top + target.height && card.top + height > target.top;

describe("placing the step card on a captured page", () => {
  it("sits beside the control, on the right first, and never on it", () => {
    expect(placeCaptureCard({ anchor: box(100, 200), area, height: 200 })!.left).toBeGreaterThan(220);
    expect(placeCaptureCard({ anchor: box(860, 200), area, height: 200 })!.left).toBeLessThan(500);
    for (let left = 16; left < 900; left += 37) for (let top = 24; top < 580; top += 41) {
      const anchor = box(left, top);
      const card = placeCaptureCard({ anchor, area, height: 200 });
      if (!card) continue;
      expect(covers(card, anchor)).toBe(false);
      expect(card.left).toBeGreaterThanOrEqual(area.left);
      expect(card.left + card.width).toBeLessThanOrEqual(area.left + area.width);
      expect(card.top).toBeGreaterThanOrEqual(area.top);
      expect(card.top + 200).toBeLessThanOrEqual(area.top + area.height);
    }
  });

  it("narrows before it gives up the place beside the control", () => {
    expect(placeCaptureCard({ anchor: box(100, 200), area, height: 200 })!.width).toBe(360);
    expect(placeCaptureCard({ anchor: box(350, 200, 330), area, height: 200 })!.width).toBe(300);
  });

  it("goes under the page when neither side is free, the page is narrow, or the control is scrolled away", () => {
    expect(placeCaptureCard({ anchor: box(200, 200, 700), area, height: 200 })).toBeUndefined();
    expect(placeCaptureCard({ anchor: box(20, 200), area: { ...area, width: 370 }, height: 200 })).toBeUndefined();
    expect(placeCaptureCard({ anchor: box(100, 700), area, height: 200 })).toBeUndefined();
    expect(placeCaptureCard({ anchor: null, area, height: 200 })).toBeUndefined();
  });

  it("clears every hotspot of a branching screenshot", () => {
    const anchor = box(100, 200, 44, 44), other = box(300, 420, 44, 44);
    const card = placeCaptureCard({ anchor, avoid: [other], area, height: 200 })!;
    expect(card.left).toBeGreaterThan(344);
  });

  it("does not depend on the measured height for its side, so it cannot flicker", () => {
    for (const height of [0, 90, 200, 900]) expect(placeCaptureCard({ anchor: box(100, 200), area, height })).toMatchObject({ width: 360 });
  });
});
