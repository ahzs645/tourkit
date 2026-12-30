"use client";

import { useEffect, useState } from "react";
import { screenshotFrameForStep } from "../browser-capture/screenshot-walkthrough";
import { Button } from "../ui/button";
import { Select } from "../ui/select";
import { CaptureDialog } from "./capture-dialog";
import { CaptureReplaySurface } from "./replay-surface";
import { SegmentedControl } from "./segmented-control";
import { listCaptureRestorePoints, type CaptureRestorePoint } from "./storage";

export function RestorePoints({ captureId, onClose, onRestore }: {
  captureId: string;
  onClose: () => void;
  onRestore: (point: CaptureRestorePoint) => Promise<void>;
}) {
  const [points, setPoints] = useState<CaptureRestorePoint[]>();
  const [selected, setSelected] = useState<string>();
  const [stepId, setStepId] = useState<string>();
  const [view, setView] = useState<"interface" | "screenshot">("interface");
  const [error, setError] = useState("");
  const [restoring, setRestoring] = useState(false);
  useEffect(() => {
    let active = true;
    void listCaptureRestorePoints(captureId).then((result) => {
      if (active) { setPoints(result); setSelected(result[0]?.id); }
    }, () => { if (active) setError("Could not read local restore points."); });
    return () => { active = false; };
  }, [captureId]);
  const point = points?.find((entry) => entry.id === selected);
  const snapshot = point?.capture;
  const stepIndex = Math.max(0, snapshot?.steps.findIndex((step) => step.id === stepId) ?? 0);
  const step = snapshot?.steps[stepIndex];
  const image = step && snapshot ? screenshotFrameForStep(snapshot, step)?.screenshot : undefined;
  const restore = (target: CaptureRestorePoint) => {
    setRestoring(true); setError("");
    void onRestore(target).catch((cause: unknown) => { setError(String(cause instanceof Error ? cause.message : cause)); setRestoring(false); });
  };
  return <CaptureDialog title="Restore points" onClose={() => { if (!restoring) onClose(); }}
    footer={point && <Button variant="primary" disabled={restoring} onClick={() => restore(point)}>{restoring ? "Restoring…" : "Restore this version"}</Button>}>
    {points === undefined && !error && <p role="status">Loading restore points…</p>}
    {points?.length === 0 && <p>Restore points are saved before checkpoint replacements, text batches, and restores.</p>}
    {point && <>
      <label className="tk-capture-field">Saved version<Select value={point.id} disabled={restoring} onChange={(event) => {
        setSelected(event.target.value); setStepId(undefined); setView("interface");
      }}>
        {points?.map((entry) => <option key={entry.id} value={entry.id}>{entry.reason} · {new Date(entry.createdAt).toLocaleString()}</option>)}
      </Select></label>
      <div className="tk-capture-version-preview">
        <h3>{point.capture.title}</h3>
        {step && snapshot && <>
          <label className="tk-capture-field">Preview step<Select value={step.id} onChange={(event) => setStepId(event.target.value)}>
            {snapshot.steps.map((entry, index) => <option key={entry.id} value={entry.id}>{index + 1}. {entry.title}{entry.disabled ? " (hidden)" : ""}</option>)}
          </Select></label>
          {image && <SegmentedControl label="Saved version view" value={view} onChange={setView}
            options={[{ value: "interface", label: "Interface" }, { value: "screenshot", label: "Screenshot" }]} />}
          {view === "screenshot" && image ? <img className="tk-capture-version-image" alt={image.alt} src={image.dataUrl} />
            : <CaptureReplaySurface key={point.id} capture={snapshot} stepIndex={stepIndex} />}
        </>}
      </div>
      <p>A restore point of the current edit will be saved before restoring.</p>
    </>}
    {error && <p role="alert" className="tk-capture-error">{error}</p>}
  </CaptureDialog>;
}
