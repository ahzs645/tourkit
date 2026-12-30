"use client";

import { useId, useState } from "react";
import type { BrowserCaptureStep } from "../browser-capture/types";
import { Button } from "../ui/button";
import { Select } from "../ui/select";

export function CheckpointPicker({ steps, stepId, onReplace, busy }: { steps: BrowserCaptureStep[]; stepId: string; onReplace: (id: string) => void; busy?: boolean }) {
  const inputId = useId();
  const [source, setSource] = useState("");
  return <details className="tk-capture-detail">
    <summary>Replace recorded checkpoint</summary>
    <div className="tk-capture-field"><label htmlFor={inputId}>Use the captured screen from</label>
      <Select size="sm" id={inputId} value={source} onChange={(event) => setSource(event.target.value)}>
        <option value="">Choose a step</option>
        {steps.map((step, index) => step.id === stepId ? null : <option key={step.id} value={step.id}>{index + 1}. {step.title}</option>)}
      </Select></div>
    <p className="tk-capture-help">Use that step’s screen, action, and screenshot if available. This step keeps its instructions and hotspot positions.</p>
    <Button size="sm" fullWidth disabled={busy || !steps.some((step) => step.id === source)} onClick={() => { onReplace(source); setSource(""); }}>Replace checkpoint</Button>
  </details>;
}
