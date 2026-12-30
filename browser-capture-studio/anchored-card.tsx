"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { pickCardPlacement, unionRect, type CardRect } from "../player/card-placement";
import { STEP_CARD_METRICS } from "../player/step-card";
import { HIGHLIGHT_RING_PADDING } from "../shared/highlight-ring";

export interface CaptureAnchor {
  left: number;
  top: number;
  width: number;
  height: number;
}

const GAP = 12;
/** Tried in order: a narrower card beside the control beats a wide one below the page. */
const CARD_WIDTHS = { editor: [290], lesson: [STEP_CARD_METRICS.default.width, STEP_CARD_METRICS.compact.width] } as const;

/**
 * The player's own placement, with the visible part of the captured page as
 * the viewport. Only the two sides are taken. The space under the page is
 * always free, so a card that fits on neither side goes there, where it
 * covers nothing, rather than above, below or in a corner of the page.
 */
export function placeCaptureCard({ anchor, area, avoid = [], kind = "lesson", height }: {
  anchor?: CaptureAnchor | null;
  area: CaptureAnchor;
  avoid?: CaptureAnchor[];
  kind?: "editor" | "lesson";
  /** Measured height of the card; 0 before the first measurement. */
  height: number;
}): { top: number; left: number; width: number; maxHeight: number } | undefined {
  const inside = anchor && anchor.top + anchor.height >= area.top && anchor.top < area.top + area.height &&
    anchor.left + anchor.width >= area.left && anchor.left < area.left + area.width;
  if (!inside || area.width < (kind === "editor" ? 540 : 620) || area.height < 184) return undefined;
  const box = (item: CaptureAnchor): CardRect => ({
    left: item.left - area.left, top: item.top - area.top,
    right: item.left - area.left + item.width, bottom: item.top - area.top + item.height,
  });
  const focus = box(anchor);
  const clear = unionRect(avoid.reduce((region, item) => unionRect(region, box(item)), focus), focus, HIGHLIGHT_RING_PADDING);
  const maxHeight = area.height - GAP * 2;
  for (const width of CARD_WIDTHS[kind]) {
    const { position, left, top } = pickCardPlacement({
      avoid: clear, focus, card: { width, height: Math.min(height || 160, maxHeight) }, viewport: area, gap: GAP, margin: GAP,
    });
    if (position === "right" || position === "left") return { width, maxHeight, left: area.left + left, top: area.top + top };
  }
  return undefined;
}

export function AnchoredCaptureCard({ children, kind = "lesson", ...place }: {
  anchor?: CaptureAnchor | null;
  area: CaptureAnchor;
  avoid?: CaptureAnchor[];
  kind?: "editor" | "lesson";
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const node = card.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setHeight(node.offsetHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const position = placeCaptureCard({ ...place, kind, height });
  return <div ref={card} className={`tk-capture-anchored-card is-${kind}${position ? " is-anchored" : ""}`} style={position}>{children}</div>;
}
