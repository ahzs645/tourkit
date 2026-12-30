"use client";

import { useId, useState } from "react";
import { screenshotFrameForStep, screenshotHotspots } from "../browser-capture/screenshot-walkthrough";
import type { BrowserCaptureHotspot, BrowserCaptureImagePoint, BrowserCapturePackage, BrowserCaptureScreenshotGuide, BrowserCaptureStep } from "../browser-capture/types";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select } from "../ui/select";
import { ScreenshotFrame } from "./screenshot-frame";
import { ScreenshotMarkup } from "./screenshot-markup";
import type { TutorialScreenshot } from "../core/screenshot";
import type { ScreenshotCrop } from "../studio/screenshot-editor-helpers";

interface ScreenshotEditorProps {
  capture: BrowserCapturePackage;
  step: BrowserCaptureStep;
  onAttach: () => void;
  onChange: (guide: BrowserCaptureScreenshotGuide) => void;
  onEditImage: (frameId: string, original: TutorialScreenshot, image: TutorialScreenshot, crop?: ScreenshotCrop) => void;
}

export function ScreenshotEditor({ capture, step, onAttach, onChange, onEditImage }: ScreenshotEditorProps) {
  const [picking, setPicking] = useState<"new" | "focus" | { id: string }>();
  const frameInputId = useId();
  const frame = screenshotFrameForStep(capture, step);
  const frames = capture.steps.filter((candidate) => candidate.screenshot);
  const guide = frame && step.screenshotGuide?.frameStepId === frame.id ? step.screenshotGuide : undefined;
  const hotspots = screenshotHotspots({ title: step.title, ...guide });
  const edit = (patch: Partial<Omit<BrowserCaptureScreenshotGuide, "frameStepId">>) => {
    if (!frame) return;
    const { hotspot, hotspots: choices, zoom, focus } = { ...guide, ...patch };
    onChange({ frameStepId: frame.id, ...(hotspot ? { hotspot } : {}), ...(choices ? { hotspots: choices } : {}),
      ...(zoom === undefined ? {} : { zoom }), ...(focus ? { focus } : {}) });
  };
  const updateHotspot = (id: string, patch: Partial<BrowserCaptureHotspot>) => edit({ hotspot: undefined, hotspots: hotspots.map((hotspot) => {
    if (hotspot.id !== id) return hotspot;
    const { destination, ...choice } = { ...hotspot, ...patch };
    return destination === undefined ? choice : { ...choice, destination };
  }) });
  const place = (point: BrowserCaptureImagePoint) => {
    if (picking === "focus") edit({ focus: point });
    else if (picking === "new") edit({ hotspot: undefined, hotspots: [...hotspots, { id: crypto.randomUUID(), point, label: hotspots.length ? `Hotspot ${hotspots.length + 1}` : step.title.slice(0, 160) }] });
    else if (picking) updateHotspot(picking.id, { point });
    setPicking(undefined);
  };
  return <div className="tk-screenshot-editor">
    <div className="tk-screenshot-tools">
      {!!frames.length && <div className="tk-screenshot-field"><label htmlFor={frameInputId}>Screenshot frame</label><Select size="sm" id={frameInputId} value={frame?.id ?? ""} onChange={(event) => { setPicking(undefined); onChange({ frameStepId: event.target.value }); }}>
        {!frame && <option value="" disabled>Choose a frame</option>}
        {frames.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.title}</option>)}
      </Select></div>}
      {frame?.screenshot && <>
        <Button size="sm" variant={picking === "new" ? "primary" : "secondary"} disabled={hotspots.length >= 20} aria-pressed={picking === "new"} onClick={() => setPicking(picking === "new" ? undefined : "new")}>{picking === "new" ? "Cancel placement" : hotspots.length ? "Add hotspot" : "Place hotspot"}</Button>
        <label>Zoom <input type="range" min="1" max="4" step="0.25" value={guide?.zoom ?? 1} onChange={(event) => edit({ zoom: Number(event.target.value) })} /><span>{guide?.zoom ?? 1}×</span></label>
        {(guide?.zoom ?? 1) > 1 && <>
          <Button size="sm" variant={picking === "focus" ? "primary" : "secondary"} aria-pressed={picking === "focus"} onClick={() => setPicking(picking === "focus" ? undefined : "focus")}>{picking === "focus" ? "Cancel focus" : "Set zoom focus"}</Button>
          {guide?.focus && <Button size="sm" onClick={() => { setPicking(undefined); edit({ focus: undefined }); }}>Reset focus</Button>}
        </>}
      </>}
      {!step.screenshot && <Button size="sm" onClick={onAttach}>Attach screenshot</Button>}
    </div>
    {picking && <p className="tk-screenshot-prompt" role="status">{picking === "focus" ? "Select the area the zoom should center on." : "Select the spot the learner should tap."}</p>}
    {frame?.screenshot ? <ScreenshotMarkup key={frame.id + ":" + frame.screenshot.width + ":" + frame.screenshot.height} capture={capture} frameId={frame.id}
      image={frame.screenshot} paused={Boolean(picking)} onTool={() => setPicking(undefined)}
      onSave={(image, crop) => onEditImage(frame.id, frame.screenshot!, image, crop)}>
      {(layer, fullSize, drawing) => <ScreenshotFrame screenshot={frame.screenshot!} zoom={guide?.zoom} focus={guide?.focus} hotspots={hotspots}
        pickLabel={picking === "focus" ? "Choose zoom focus on screenshot" : "Choose hotspot on screenshot"}
        onPick={picking ? place : undefined} onMove={drawing ? undefined : (hotspot, point) => updateHotspot(hotspot.id, { point })}
        editorLayer={layer} unzoomed={fullSize} />}
      </ScreenshotMarkup>
      : <p>{frames.length ? "Choose a screenshot frame to add an interactive hotspot." : "Attach a screenshot to build this step."}</p>}
    {!!hotspots.length && <ol className="tk-hotspot-list">{hotspots.map((hotspot, index) => <li key={hotspot.id}>
      <label className="tk-capture-field">Hotspot {index + 1} label<Input size="sm" key={hotspot.label} defaultValue={hotspot.label} maxLength={160}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={(event) => {
        const label = event.target.value.trim();
        if (label && label !== hotspot.label) updateHotspot(hotspot.id, { label });
        else event.target.value = hotspot.label;
      }} /></label>
      <label className="tk-capture-field">Go to<Select size="sm" aria-label={`Destination for hotspot ${index + 1}`} value={hotspot.destination === null ? "end:" : hotspot.destination ? `step:${hotspot.destination}` : "next:"} onChange={(event) => {
        const value = event.target.value;
        updateHotspot(hotspot.id, { destination: value === "next:" ? undefined : value === "end:" ? null : value.slice(5) });
      }}><option value="next:">Next step</option><option value="end:">Finish walkthrough</option>
        {capture.steps.map((candidate, i) => !candidate.disabled && candidate.id !== step.id ? <option key={candidate.id} value={`step:${candidate.id}`}>{i + 1}. {candidate.title}</option> : null)}
      </Select></label>
      <Button size="sm" variant={typeof picking === "object" && picking.id === hotspot.id ? "primary" : "secondary"} aria-label={`Move hotspot ${index + 1}`} aria-pressed={typeof picking === "object" && picking.id === hotspot.id} onClick={() => setPicking(typeof picking === "object" && picking.id === hotspot.id ? undefined : { id: hotspot.id })}>Move</Button>
      <Button size="sm" aria-label={`Remove hotspot ${index + 1}`} onClick={() => { setPicking(undefined); edit({ hotspot: undefined, hotspots: hotspots.filter((item) => item.id !== hotspot.id) }); }}>Remove</Button>
    </li>)}</ol>}
  </div>;
}
