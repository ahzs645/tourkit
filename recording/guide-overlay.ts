import type { TutorialExportOptions } from "../export/options";
import type { TutorialDomPolicy } from "../player/dom-policy";
import { syncStageOverlay } from "../studio/stage-overlay";
import type { TutorialCaptureStep } from "./capture-all";

type Marks = Pick<TutorialExportOptions, "highlightStyle" | "numberScreenshots">;

/** Prefer the horizontal axis on wide screens. The tip stops outside the
 * control and both the tail and badge participate in screenshot framing. */
export function guidePointer(rect: DOMRect, width: number, height: number, arrow: boolean, radius: number) {
  const x = Math.max(radius, Math.min(width - radius, rect.left + rect.width / 2));
  const y = Math.max(radius, Math.min(height - radius, rect.top + rect.height / 2));
  const sides = [
    { room: width - rect.right, x: rect.right, y, dx: 1, dy: 0 },
    { room: rect.left, x: rect.left, y, dx: -1, dy: 0 },
    { room: height - rect.bottom, x, y: rect.bottom, dx: 0, dy: 1 },
    { room: rect.top, x, y: rect.top, dx: 0, dy: -1 },
  ];
  if (width < radius * 2 || height < radius * 2) return;
  const side = sides.sort((a, b) => b.room - a.room)[0]!;
  const length = arrow ? Math.min(58, side.room - 12 - radius * 2) : 0;
  if (side.room < 12 + radius * 2 || (arrow && length < 22)) return;
  const { dx, dy } = side;
  const tip = { x: side.x + dx * 7, y: side.y + dy * 7 };
  return { tip, dx, dy, length, centre: { x: tip.x + dx * (length + radius), y: tip.y + dy * (length + radius) } };
}

/** Draw only on the isolated capture frame. Authored focus areas are kept. */
export function drawGuideOverlay(frame: HTMLIFrameElement, step: TutorialCaptureStep, marks: Marks, domPolicy?: TutorialDomPolicy) {
  syncStageOverlay(frame, [{ ...step, focused: true, pointer: false }], { highlight: true, markers: false, card: false }, domPolicy);
  const doc = frame.contentDocument;
  const root = doc?.getElementById("tourkit-stage-overlay");
  const ring = root?.querySelector<HTMLElement>("[data-studio-ring]");
  if (step.highlights?.some(item => item.number)) {
    const missing = step.highlights.filter(item => item.number && !root?.querySelector(`[data-field-number="${item.number}"]`));
    if (missing.length) throw new Error(`Cannot see field ${missing.map(item => item.number).join(", ")} for “${step.title}”. Check the field anchors and capture timing.`);
    // Authored field numbers are local to this illustration. Do not add a
    // different automatic action number beside the same control.
    if (step.highlights.some(item => item.target.anchor === (step.targetId ?? step.anchorId))) ring?.remove();
    return;
  }
  const arrow = marks.highlightStyle !== "box";
  const number = marks.numberScreenshots ? step.actionNumber : undefined;
  if (!doc || !root || !ring || (!arrow && !number)) return;
  const rect = ring.getBoundingClientRect();
  const radius = number ? Math.max(15, 6 + String(number).length * 5) : 0;
  const pointer = guidePointer(rect, doc.documentElement.clientWidth, doc.documentElement.clientHeight, arrow, radius);
  if (!pointer) return; // A full-window target keeps its outline.
  const { tip, dx, dy, length, centre } = pointer;
  if (marks.highlightStyle === "arrow") {
    ring.remove();
    root.querySelector("[data-studio-region]")?.remove();
  }
  if (arrow) {
    // Give the SVG its actual bounds. A one-pixel overflowing SVG loses
    // its path when the DOM renderer rasterizes it as a separate image.
    const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    const left = tip.x + Math.min(0, dx * length) - 12;
    const top = tip.y + Math.min(0, dy * length) - 12;
    const w = Math.abs(dx) * length + 24, h = Math.abs(dy) * length + 24;
    svg.dataset.tutorialFocus = "guide-arrow";
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.style.cssText = `position:fixed;left:${left}px;top:${top}px;pointer-events:none;`;
    const x = tip.x - left, y = tip.y - top;
    for (const [color, stroke] of [["white", "8"], ["#c81e30", "5"]] as const) {
      const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", `M${x + dx * length} ${y + dy * length}L${x} ${y} M${x + dx * 12 - dy * 7} ${y + dy * 12 + dx * 7}L${x} ${y}L${x + dx * 12 + dy * 7} ${y + dy * 12 - dx * 7}`);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", color);
      path.setAttribute("stroke-width", stroke);
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("stroke-linecap", "round");
      svg.append(path);
    }
    root.append(svg);
  }
  if (number) {
    const badge = doc.createElement("div");
    badge.dataset.tutorialFocus = "guide-number";
    badge.textContent = String(number);
    badge.style.cssText = `position:fixed;left:${centre.x - radius}px;top:${centre.y - radius}px;width:${radius * 2}px;height:${radius * 2}px;` +
      `background:#c81e30;color:white;border:2px solid white;border-radius:50%;font:bold 16px/${radius * 2 - 4}px Arial,sans-serif;text-align:center;box-sizing:border-box;`;
    root.append(badge);
  }
}
