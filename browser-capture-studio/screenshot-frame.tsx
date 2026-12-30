"use client";

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import type { BrowserCaptureHotspot, BrowserCaptureImagePoint } from "../browser-capture/types";
import type { TutorialScreenshot } from "../core/screenshot";
import { HIGHLIGHT_RING_CLASS, HIGHLIGHT_RING_CSS, HIGHLIGHT_RING_STYLE } from "../shared/highlight-ring";
import { AnchoredCaptureCard } from "./anchored-card";

interface ScreenshotFrameProps {
  screenshot: TutorialScreenshot;
  hotspots?: BrowserCaptureHotspot[];
  focus?: BrowserCaptureImagePoint;
  zoom?: number;
  onActivate?: (hotspot: BrowserCaptureHotspot) => void;
  pickLabel?: string;
  onPick?: (point: BrowserCaptureImagePoint) => void;
  onMove?: (hotspot: BrowserCaptureHotspot, point: BrowserCaptureImagePoint) => void;
  editorLayer?: ReactNode;
  unzoomed?: boolean;
  lesson?: ReactNode;
}

const unit = (value: number) => Math.min(1, Math.max(0, value));

export function ScreenshotFrame({ screenshot, hotspots = [], focus, zoom = 1, onActivate, onPick, onMove, editorLayer, unzoomed, lesson, pickLabel }: ScreenshotFrameProps) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [drag, setDrag] = useState<{ id: string; point: BrowserCaptureImagePoint }>();
  const start = useRef<{ id: string; x: number; y: number }>(null);
  const hasLesson = Boolean(lesson);
  useEffect(() => {
    if (!hasLesson || !frame.current) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [hasLesson]);
  const bounds = (axis: "x" | "y") => {
    const positions = hotspots.map(({ point }) => point[axis]);
    return positions.length ? [Math.min(...positions), Math.max(...positions)] as const : undefined;
  };
  const horizontal = bounds("x"), vertical = bounds("y");
  const spread = Math.max(horizontal ? horizontal[1] - horizontal[0] : 0, vertical ? vertical[1] - vertical[0] : 0);
  const scale = onPick || unzoomed ? 1 : Math.min(zoom, spread ? 1 / spread : zoom);
  const center = focus ?? hotspots[0]?.point ?? { x: 0.5, y: 0.5 };
  const origin = (position: number, extent?: readonly [number, number]) => {
    const span = 1 / scale;
    const min = extent ? Math.max(0, extent[1] - span) : 0;
    const max = extent ? Math.min(1 - span, extent[0]) : 1 - span;
    return Math.min(max, Math.max(min, position - span / 2));
  };
  const left = origin(center.x, horizontal);
  const top = origin(center.y, vertical);
  const pointAt = (event: MouseEvent | PointerEvent) => {
    const rect = frame.current?.getBoundingClientRect();
    return rect?.width && rect.height ? { x: unit(left + (event.clientX - rect.left) / rect.width / scale),
      y: unit(top + (event.clientY - rect.top) / rect.height / scale) } : { x: 0.5, y: 0.5 };
  };
  const visual = (point: BrowserCaptureImagePoint) => ({ x: unit((point.x - left) * scale), y: unit((point.y - top) * scale) });
  const marks = hasLesson ? hotspots.map(({ point }) => {
    const { x, y } = visual(point);
    return { left: x * size.width - 22, top: y * size.height - 22, width: 44, height: 44 };
  }) : [];
  return <div className="tk-screenshot-scene"><style>{HIGHLIGHT_RING_CSS}</style><div ref={frame} className="tk-screenshot-frame" style={{ aspectRatio: `${screenshot.width}/${screenshot.height}` }}>
    <img src={screenshot.dataUrl} alt={screenshot.alt} draggable={false} style={{ width: `${scale * 100}%`, left: `${-left * scale * 100}%`, top: `${-top * scale * 100}%` }} />
    {editorLayer}
    {hotspots.map((hotspot, index) => {
      const { x, y } = visual(drag?.id === hotspot.id ? drag.point : hotspot.point);
      const marker = { left: `${x * 100}%`, top: `${y * 100}%` };
      const hit = { left: `clamp(22px, ${marker.left}, calc(100% - 22px))`, top: `clamp(22px, ${marker.top}, calc(100% - 22px))` };
      return <span key={hotspot.id}>
        <span className={`tk-screenshot-marker ${HIGHLIGHT_RING_CLASS}`} style={{ ...HIGHLIGHT_RING_STYLE, borderRadius: "50%", ...marker }} aria-hidden="true">{hotspots.length > 1 ? index + 1 : ""}</span>
        {onActivate && <button type="button" className="tk-screenshot-hit" aria-label={`Activate hotspot: ${hotspot.label}`}
          style={hit} onClick={() => onActivate(hotspot)} />}
        {onMove && !onPick && <button type="button" className="tk-screenshot-hit is-draggable" aria-label={`Drag hotspot ${index + 1}: ${hotspot.label}`} style={hit}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            start.current = { id: hotspot.id, x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => { if (start.current?.id === hotspot.id) setDrag({ id: hotspot.id, point: pointAt(event) }); }}
          onPointerUp={(event) => {
            const press = start.current;
            if (press?.id !== hotspot.id) return;
            start.current = null; setDrag(undefined);
            if (Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 3) onMove(hotspot, pointAt(event));
          }}
          onPointerCancel={() => { start.current = null; setDrag(undefined); }}
          onKeyDown={(event) => {
            const delta = 0.01;
            const keys: Record<string, [number, number]> = { ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta] };
            const direction = keys[event.key];
            if (direction) {
              event.preventDefault();
              onMove(hotspot, { x: unit(hotspot.point.x + direction[0]), y: unit(hotspot.point.y + direction[1]) });
            }
          }} />}
      </span>;
    })}
    {onPick && <button type="button" className="tk-screenshot-pick" aria-label={pickLabel ?? "Place hotspot"}
      onClick={(event) => onPick(event.detail ? pointAt(event) : { x: 0.5, y: 0.5 })} />}
  </div>
    {lesson && <AnchoredCaptureCard area={{ left: 0, top: 0, ...size }} anchor={marks[0]} avoid={marks.slice(1)}>{lesson}</AnchoredCaptureCard>}
  </div>;
}
