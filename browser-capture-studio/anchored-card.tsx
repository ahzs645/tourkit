"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export interface CaptureAnchor {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function AnchoredCaptureCard({ anchor, area, avoid = [], kind = "lesson", children }: {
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
  const width = kind === "editor" ? 290 : 272;
  const gap = 12;
  const inside = anchor && anchor.top + anchor.height >= area.top && anchor.top < area.top + area.height &&
    anchor.left + anchor.width >= area.left && anchor.left < area.left + area.width;
  let position: { top: number; left: number; width: number; maxHeight: number } | undefined;
  if (inside && area.width >= (kind === "editor" ? 540 : 620) && area.height >= 184) {
    const right = anchor.left + anchor.width + gap;
    const left = anchor.left - gap - width;
    const maxHeight = area.height - gap * 2;
    const cardHeight = Math.min(height || 160, maxHeight);
    const top = Math.min(Math.max(area.top + gap, anchor.top), area.top + area.height - cardHeight - gap);
    const placement = [right, left].find((x) => x >= area.left + gap && x + width <= area.left + area.width - gap &&
      !avoid.some((box) => x < box.left + box.width && x + width > box.left));
    if (placement !== undefined) position = { width, maxHeight, left: placement, top };
  }
  return <div ref={card} className={`tk-capture-anchored-card is-${kind}${position ? " is-anchored" : ""}`} style={position}>{children}</div>;
}
