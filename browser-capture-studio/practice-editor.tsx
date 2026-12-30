"use client";
import { useEffect, useState, type ReactElement } from "react";
import { captureControls, captureCoverage, exportBrowserCaptureZip, importBrowserCapture, parseBrowserCapture, type BrowserCapturePackage, type BrowserCaptureStep, type BrowserCaptureTarget, type CaptureCondition, type CaptureControl } from "../browser-capture";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { downloadCaptureFile } from "./model";
import { joinRecording, redactRecording } from "./recording-tools";
import type { CaptureReplaySurfaceHandle } from "./replay-surface";

interface Props {
  capture: BrowserCapturePackage;
  step: BrowserCaptureStep;
  patch: (changes: Partial<BrowserCaptureStep>) => void;
  change: (capture: BrowserCapturePackage) => void;
  select: (callback: (target: BrowserCaptureTarget) => void) => void;
  surface: () => CaptureReplaySurfaceHandle | null;
  run: (operation: () => Promise<void>) => Promise<void>;
}

export function PracticeEditor({ capture, step, patch, change, select, surface, run }: Props): ReactElement {
  const [controls, setControls] = useState<CaptureControl[]>([]);
  const [take, setTake] = useState<BrowserCapturePackage>();
  const [from, setFrom] = useState("");
  const [phrase, setPhrase] = useState("");
  const [destination, setDestination] = useState("");
  const [name, setName] = useState(step.variable ?? "");
  const [services, setServices] = useState(() => JSON.stringify(capture.services ?? {}, null, 2));
  useEffect(() => setName(step.variable ?? ""), [step.variable]);
  const servicesJSON = JSON.stringify(capture.services ?? {}, null, 2);
  useEffect(() => setServices(servicesJSON), [servicesJSON]);
  const options = capture.steps.map((s, i) => <option key={s.id} value={s.id} disabled={s.disabled}>{i + 1}. {s.title}</option>);
  const variables = [...new Set(capture.steps.flatMap(s => [...(s.variable ? [s.variable] : []), ...(s.rules ?? []).flatMap(r => "variable" in r ? [r.variable] : [])]))];
  const coverage = captureCoverage(capture);
  const condition = step.condition;
  const priorInput = capture.steps.slice(0, capture.steps.indexOf(step)).reverse().find(item => !item.disabled && item.variable);
  const setEntry = (entry: string) => change({
    ...capture, updatedAt: new Date().toISOString(),
    manifest: { mode: capture.services ? "interface-with-fixtures" : "interface", requires: ["rrweb", "sandboxed-dom"], ...(entry ? {entryStepId: entry} : {}) },
  });
  const readControls = () => {
    const replay = surface();
    const doc = replay?.getDocument();
    if (replay && doc) setControls(captureControls(doc, step, replay.describe));
  };
  const setRule = (updates: Partial<CaptureCondition>) => {
    const next = { ...condition!, ...updates };
    if (!next.otherwise) delete next.otherwise;
    patch({ condition: next });
  };
  const field = ["input", "change"].includes(step.action);
  return <div className="tk-capture-inspector-section tk-capture-practice">
    <div className="tk-capture-section-title">Practice behavior</div>
    {step.rules?.length ? <details><summary>Simulation rules · {step.rules.length}</summary>
      {step.rules.map((rule,i)=><p key={i}>{rule.kind} <Button size="sm" variant="ghost" onClick={()=>patch({rules:step.rules!.filter((_,j)=>i!==j)})}>Remove rule {i+1}</Button></p>)}
    </details> : null}
    <details><summary>Inputs and outcomes</summary>
      <label className="tk-capture-field">Start practice at<Select size="sm" value={capture.manifest?.entryStepId ?? ""} onChange={event => setEntry(event.target.value)}><option value="">First included step</option>{options}</Select></label>
      {step.action === "click" && !condition && priorInput?.variable && <>
        <p>Suggested check based on the preceding input. Confirm whether this answer is required.</p>
        <Button size="sm" onClick={() => patch({ condition: { variable: priorInput.variable!, operator: "required" } })}>Require {priorInput.variable}</Button>
      </>}
      {field && <>
        <label className="tk-capture-field">Save input as<Input size="sm" value={name} placeholder="e.g. title" maxLength={48} onChange={event => setName(event.target.value)} /></label>
        <Button size="sm" disabled={Boolean(name && (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name) || ["constructor","prototype"].includes(name)))} onClick={() => patch({ variable: name || undefined })}>Apply variable</Button>
        <label className="tk-capture-field">Required answer (optional)<Input size="sm" value={step.value ?? ""} onChange={event => patch({ value: event.target.value || undefined })} /></label>
      </>}
      <label className="tk-capture-field">On success<Select size="sm" value={step.finishOnSuccess ? "#finish" : step.nextStepId ?? ""} onChange={event => patch({ nextStepId: event.target.value === "#finish" ? undefined : event.target.value || undefined, finishOnSuccess: event.target.value === "#finish" || undefined })}><option value="">Next included step</option><option value="#finish">Finish this path</option>{options}</Select></label>
      <label className="tk-capture-field">Check variable<Select size="sm" value={condition?.variable ?? ""} onChange={event => patch({ condition: event.target.value ? { variable: event.target.value, operator: "required" } : undefined })}><option value="">No validation</option>{variables.map(v => <option key={v}>{v}</option>)}</Select></label>
      {!field && !variables.length && <p>Give a previous input or change step a variable name to validate it here.</p>}
      {condition && <>
        <label className="tk-capture-field">Rule<Select size="sm" value={condition.operator} onChange={event => setRule({ operator: event.target.value as CaptureCondition["operator"], expected: event.target.value === "minLength" ? "1" : "" })}><option value="required">Has a value</option><option value="equals">Equals</option><option value="contains">Contains</option><option value="minLength">Minimum length</option></Select></label>
        {condition.operator !== "required" && <label className="tk-capture-field">Expected value<Input size="sm" maxLength={2000} value={condition.expected ?? ""} onChange={event => setRule({ expected: condition.operator === "minLength" ? event.target.value.replace(/\D/g, "").slice(0, 5) || "0" : event.target.value })} /></label>}
        <label className="tk-capture-field">On error<Select size="sm" value={condition.otherwise ?? ""} onChange={event => setRule({ otherwise: event.target.value })}><option value="">Stay and retry</option>{options}</Select></label>
        <label className="tk-capture-field">Error message<Input size="sm" maxLength={500} value={condition.message ?? ""} onChange={event => setRule({ message: event.target.value })} /></label>
      </>}
    </details>
    <details><summary>Show a learner’s answer</summary>
      <p>Pick a text-only label on this screen. Use double braces around a variable name, such as {"{{title}}"}.</p>
      {step.bindings?.map((binding, i) => <div key={i}><label className="tk-capture-field">{binding.target.label || "Text"}<Input size="sm" maxLength={4000} value={binding.template} onChange={event => patch({ bindings: step.bindings!.map((b, index) => index === i ? { ...b, template: event.target.value } : b) })}/></label>
        <Button size="sm" variant="ghost" onClick={() => patch({ bindings: step.bindings!.filter((_, index) => index !== i) })}>Remove binding</Button></div>)}
      <Button size="sm" disabled={!variables.length} onClick={() => select(target => {
        patch({ bindings: [...(step.bindings ?? []), { target, template: "{{" + variables[0] + "}}" }] });
      })}>Pick display text</Button>
      <p>{variables.length ? "Available inputs · " + variables.join(", ") : "Name an input first."}</p>
    </details>
    <details><summary>Link another control</summary>
      {step.links?.map((link, i) => <div key={i}>{link.target.label} → {capture.steps.find(s => s.id === link.stepId)?.title}<Button size="sm" variant="ghost" onClick={() => patch({ links: step.links!.filter((_, index) => index !== i) })}>Remove link</Button></div>)}
      <label className="tk-capture-field">Destination<Select size="sm" value={destination} onChange={event => setDestination(event.target.value)}><option value="">Choose a step</option>{options}</Select></label>
      <Button size="sm" disabled={!destination} onClick={() => select(target => patch({ links: [...(step.links ?? []).filter(link => link.target.nodeId !== target.nodeId), { target, stepId: destination }] }))}>Pick linked control</Button>
    </details>
    <details onToggle={event => { if (event.currentTarget.open) readControls(); }}><summary>Interaction coverage</summary>
      <p>{coverage.steps} steps · {coverage.screenshots} images · {coverage.resources} assets · {coverage.fixtures} API fixtures</p>
      {coverage.findings.map(item => <p key={item}>{item}</p>)}
      <Button size="sm" onClick={readControls}>Check this screen</Button>
      <ul>{controls.map(item => <li key={item.target.nodeId}><strong>{item.status}</strong> · {item.target.label}</li>)}</ul>
      <Button size="sm" variant="ghost" onClick={() => downloadCaptureFile(new Blob([JSON.stringify({ ...coverage, stepId: step.id, controls }, null, 2)], {type:"application/json"}), "step-coverage.json")}>Save screen report</Button>
    </details>
    <details><summary>Join or replace a recording</summary>
      <p>Link appended steps using On success, On error or Link another control. Record a second take at the same viewport size. Import it here to append a branch or replace this step’s screen. The editable file retains both histories.</p>
      <Input size="sm" type="file" className="h-auto" aria-label="Import another take" accept=".tourkit,.json,.zip" onChange={event => { const file = event.target.files?.[0]; if (file) void run(async () => { const loaded = await importBrowserCapture(file); setTake(loaded); setFrom(loaded.steps[0]?.id ?? ""); }); }} />
      {take && <>
        <Button size="sm" onClick={() => run(async () => change(joinRecording(capture, take)))}>Append all steps</Button>
        <label className="tk-capture-field">Replacement step<Select size="sm" value={from} onChange={event => setFrom(event.target.value)}>{take.steps.map((s, i) => <option key={s.id} value={s.id}>{i+1}. {s.title}</option>)}</Select></label>
        <Button size="sm" disabled={!from} onClick={() => run(async () => change(joinRecording(capture, take, { id: step.id, from })))}>Replace this screen</Button>
      </>}
    </details>
    <details><summary>Simulated API data</summary>
      <p>Define JSON fixtures and collections for an integrated demo. Captured DOM playback uses the recorded screens and rules above.</p>
      <label className="tk-capture-field">Services JSON<Textarea size="sm" value={services} rows={8} onChange={event => setServices(event.target.value)} /></label>
      <Button size="sm" onClick={() => run(async () => change(parseBrowserCapture({ ...capture, manifest: { requires: ["rrweb", "sandboxed-dom"], ...capture.manifest, mode: "interface-with-fixtures" }, services: JSON.parse(services), updatedAt: new Date().toISOString(), privacy: { mode: "unreviewed" } })))}>Validate and save services</Button>
    </details>
    <details><summary>Redact a copy</summary>
      <p>Remove exact text throughout saved events and API data. This copy drops bundled assets and screenshots. Review it before sharing. Your original stays here.</p>
      <label className="tk-capture-field">Private text<Input size="sm" type="password" autoComplete="off" value={phrase} onChange={event => setPhrase(event.target.value)} /></label>
      <Button size="sm" disabled={!phrase.trim()} onClick={() => run(async () => { const redacted = redactRecording(capture, phrase); downloadCaptureFile(await exportBrowserCaptureZip(redacted), "redacted.tourkit"); setPhrase(""); })}>Save redacted copy</Button>
    </details>
  </div>;
}
