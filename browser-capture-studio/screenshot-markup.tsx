"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { BrowserCapturePackage } from "../browser-capture/types";
import type { TutorialScreenshot } from "../core/screenshot";
import { bakeTutorialScreenshot, drawScreenshotAnnotations, screenshotRectangle,
  type ScreenshotAnnotation, type ScreenshotCrop, type ScreenshotPoint } from "../studio/screenshot-editor-helpers";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { screenshotCropConflicts } from "./screenshot-edits";

const tools = [["arrow", "Arrow"], ["number", "Number"], ["redact", "Redact"], ["crop", "Crop"]] as const;
type Tool = (typeof tools)[number][0];
type Draft = { annotations: ScreenshotAnnotation[]; crop?: ScreenshotCrop };
type Drag = { start: ScreenshotPoint; end: ScreenshotPoint };
const blank: Draft = { annotations: [] };

export function ScreenshotMarkup({ capture, frameId, image, paused, onTool, onSave, children }: {
  capture: BrowserCapturePackage;
  frameId: string;
  image: TutorialScreenshot;
  paused: boolean;
  onTool: () => void;
  onSave: (image: TutorialScreenshot, crop?: ScreenshotCrop) => void;
  children: (layer: ReactNode, fullSize: boolean, drawing: boolean) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [tool, setTool] = useState<Tool>();
  const [draft, setDraft] = useState<Draft>(blank);
  const [history, setHistory] = useState<Draft[]>([]);
  const [drag, setDrag] = useState<Drag>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dragStart = useRef<ScreenshotPoint>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const activeTool = paused ? undefined : tool;
  const conflicts = draft.crop ? screenshotCropConflicts(capture, frameId, image, draft.crop) : [];
  const nextNumber = draft.annotations.filter((annotation) => annotation.kind === "number").length + 1;
  const selecting = Boolean(open && activeTool);
  const hasDraft = Boolean(draft.annotations.length || draft.crop);

  function commit(next: Draft) {
    setHistory((previous) => [...previous, draft]);
    setDraft(next); setError("");
  }
  function add(start: ScreenshotPoint, end: ScreenshotPoint) {
    if (activeTool === "crop") commit({ ...draft, crop: screenshotRectangle(start, end, image.width, image.height) });
    else if (activeTool) {
      const annotation: ScreenshotAnnotation = activeTool === "arrow" ? { kind: "arrow", start, end }
        : activeTool === "number" ? { kind: "number", start, number: nextNumber }
        : { kind: "redact", rect: screenshotRectangle(start, end, image.width, image.height) };
      commit({ ...draft, annotations: [...draft.annotations, annotation] });
    }
  }
  const point = (event: PointerEvent<HTMLElement>): ScreenshotPoint => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(image.width, (event.clientX - rect.left) * image.width / rect.width)),
      y: Math.max(0, Math.min(image.height, (event.clientY - rect.top) * image.height / rect.height)) };
  };
  const displayedCrop = drag && activeTool === "crop" ? screenshotRectangle(drag.start, drag.end, image.width, image.height) : draft.crop;
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context || !open) return;
    const annotations = [...draft.annotations];
    if (drag && activeTool === "arrow") annotations.push({ kind: "arrow", ...drag });
    if (drag && activeTool === "redact") annotations.push({ kind: "redact", rect: screenshotRectangle(drag.start, drag.end, image.width, image.height) });
    context.clearRect(0, 0, image.width, image.height);
    drawScreenshotAnnotations(context, annotations, image.width / 1280);
  }, [activeTool, draft.annotations, drag, image.height, image.width, open]);

  const close = () => { setOpen(false); setTool(undefined); setDraft(blank); setHistory([]); setDrag(undefined); dragStart.current = null; setError(""); };
  const save = async () => {
    setBusy(true); setError("");
    try {
      const baked = await bakeTutorialScreenshot(image, draft.annotations, draft.crop);
      onSave(baked, draft.crop);
      close();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "The screenshot edits could not be saved."); }
    finally { setBusy(false); }
  };
  const layer = open && <>
    <canvas ref={canvas} className="tk-screenshot-markup-preview" width={image.width} height={image.height} aria-hidden="true" />
    {displayedCrop && <div className="tk-screenshot-crop-preview" aria-hidden="true" style={{
      left: `${displayedCrop.x / image.width * 100}%`, top: `${displayedCrop.y / image.height * 100}%`,
      width: `${displayedCrop.width / image.width * 100}%`, height: `${displayedCrop.height / image.height * 100}%`,
    }} />}
    {selecting && <div className="tk-screenshot-markup-input" aria-hidden="true"
      onPointerDown={(event) => {
        if (busy || event.button !== 0) return;
        const start = point(event);
        if (activeTool === "number") { add(start, start); return; }
        event.currentTarget.setPointerCapture(event.pointerId);
        dragStart.current = start; setDrag({ start, end: start });
      }}
      onPointerMove={(event) => { if (dragStart.current) setDrag({ start: dragStart.current, end: point(event) }); }}
      onPointerUp={(event) => {
        const start = dragStart.current;
        dragStart.current = null; setDrag(undefined);
        if (!start) return;
        const end = point(event);
        if (Math.hypot(end.x - start.x, end.y - start.y) >= 2) add(start, end);
      }}
      onPointerCancel={() => { dragStart.current = null; setDrag(undefined); }} />}
  </>;
  return <>
    {!open ? <div className="tk-screenshot-tools"><Button size="sm" onClick={() => { onTool(); setOpen(true); }}>Annotate screenshot</Button></div>
      : <div className="tk-screenshot-tools" role="group" aria-label="Screenshot markup">
        {tools.map(([id, label]) => <Button key={id} size="sm" variant={activeTool === id ? "primary" : "secondary"} aria-pressed={activeTool === id} disabled={busy} onClick={() => {
          onTool(); setTool(activeTool === id ? undefined : id);
        }}>{label}</Button>)}
        <Button size="sm" disabled={!history.length || busy} onClick={() => {
          setDraft(history.at(-1)!); setHistory((previous) => previous.slice(0, -1)); setError("");
        }}>Undo markup</Button>
        <Button size="sm" disabled={busy} onClick={close}>Cancel markup</Button>
        <Button size="sm" variant="primary" disabled={!hasDraft || busy || !!conflicts.length} onClick={() => void save()}>Save screenshot edits</Button>
      </div>}
    {conflicts.length > 0 && <p role="alert" className="tk-capture-error">This crop cuts out {conflicts.length === 1 ? `“${conflicts[0]!.label}”` : `${conflicts.length} hotspots`}. Expand the crop or move the hotspots before saving.</p>}
    {error && <p role="alert" className="tk-capture-error">{error}</p>}
    {children(layer, open, selecting)}
    {open && activeTool && <details className="tk-capture-detail tk-screenshot-coordinates">
      <summary>Place with coordinates</summary>
      <form onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const start = { x: Number(data.get("x")), y: Number(data.get("y")) };
        add(start, { x: Math.min(image.width, start.x + Number(data.get("width"))), y: Math.min(image.height, start.y + Number(data.get("height"))) });
      }}>
        <label className="tk-capture-field">X <Input size="sm" name="x" type="number" min="0" max={image.width - 1} defaultValue="0" required /></label>
        <label className="tk-capture-field">Y <Input size="sm" name="y" type="number" min="0" max={image.height - 1} defaultValue="0" required /></label>
        {activeTool !== "number" && <>
          <label className="tk-capture-field">Width <Input size="sm" name="width" type="number" min="1" max={image.width} defaultValue={Math.max(1, Math.floor(image.width / 2))} required /></label>
          <label className="tk-capture-field">Height <Input size="sm" name="height" type="number" min="1" max={image.height} defaultValue={Math.max(1, Math.floor(image.height / 2))} required /></label>
        </>}
        <Button size="sm" type="submit" disabled={busy}>Place {activeTool}</Button>
      </form>
    </details>}
  </>;
}
