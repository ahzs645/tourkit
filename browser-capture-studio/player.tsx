"use client";

import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { downloadCaptureFile } from "./model";
import { entryStep } from "../browser-capture/practice";
import { ArrowLeft, ArrowRight, Check, Pause, Play, RotateCcw } from "lucide-react";
import type { BrowserCapturePackage } from "../browser-capture/types";
import { captureResumeStepId, useCaptureProgress, type CaptureProgressOptions } from "./use-capture-progress";
import { CaptureReplaySurface, type CaptureReplaySurfaceHandle } from "./replay-surface";
import "./capture-studio.css";

export interface BrowserCapturePlayerProps extends CaptureProgressOptions {
  capture: BrowserCapturePackage;
  viewport?: Pick<BrowserCapturePackage["viewport"], "width" | "height">;
  className?: string;
  /** Opens here instead of at a saved step. */
  initialStepId?: string;
}

/** A standalone learner view. No authoring controls or application scripts. */
export function BrowserCapturePlayer({ capture, viewport, className = "", initialStepId, ...progress }: BrowserCapturePlayerProps): ReactElement {
  const active = useMemo(() => capture.steps.map((step, index) => step.disabled ? -1 : index).filter((index) => index >= 0), [capture.steps]);
  const [stepIndex, setStepIndex] = useState(() => {
    const openAt = initialStepId ?? captureResumeStepId(capture, progress);
    const initial = capture.steps.findIndex((step) => step.id === openAt);
    return initial < 0 ? entryStep(capture) : active.find((index) => index >= initial) ?? active.at(-1) ?? 0;
  });
  const [hasBack, setHasBack] = useState(false);
  const [watch, setWatch] = useState(progress.mode === "autoplay");
  const [complete, setComplete] = useState(false);
  const [files, setFiles] = useState<ReadonlyMap<string,string>>(new Map());
  const [notice, setNotice] = useState("");
  const run = useCaptureProgress({ ...progress, capture, stepIndex, watching: watch });
  const replay = useRef<CaptureReplaySurfaceHandle>(null);
  const position = Math.max(0, active.indexOf(stepIndex));
  const step = capture.steps[stepIndex];
  const last = position === active.length - 1;
  const next = () => replay.current?.next();
  useEffect(() => {
    if (!watch || complete) return;
    const timer = setTimeout(next, 3500);
    return () => clearTimeout(timer);
  }, [watch, complete, stepIndex]);
  const reset = () => {
    run.restarted();
    setComplete(false); setWatch(false); setNotice(""); setHasBack(false); replay.current?.reset();
  };
  const changed = (index: number) => {
    setStepIndex(index); setNotice(""); setHasBack(replay.current?.canGoBack() ?? false);
  };

  if (!active.length) return <div className={`tk-capture tk-capture-player ${className}`}><section className="tk-capture-lesson-card"><div className="tk-capture-lesson-copy"><h2>No published steps</h2><p>Open this recording in Capture Studio and include at least one step in the tutorial.</p></div></section></div>;

  const lesson = <section className="tk-capture-lesson-card" aria-live="polite">
      {complete ? <><span className="tk-capture-complete-icon"><Check size={22} /></span><div className="tk-capture-lesson-copy"><span className="tk-capture-eyebrow">Walkthrough complete</span><h2>You have reached the end.</h2><p>You can reset the tutorial to practice again.</p></div><button className="tk-capture-button is-primary" onClick={reset}>Practice again</button></> : <>
        <div className="tk-capture-step-number">{position + 1}</div>
        <div className="tk-capture-lesson-copy"><span className="tk-capture-eyebrow">Step {position + 1} of {active.length}</span><h2>{step?.title}</h2><p>{step?.instruction}</p>{notice && <span role="status" className="tk-capture-player-notice">{notice} <button className="tk-capture-text-button" onClick={() => replay.current?.retry()}>Retry step</button></span>}</div>
        <div className="tk-capture-lesson-actions"><button className="tk-capture-button" aria-label={watch ? "Pause demonstration" : "Watch demonstration"} onClick={() => setWatch((value) => !value)}>{watch ? <Pause size={15} /> : <Play size={15} />}{watch ? "Pause" : "Watch"}</button><button className="tk-capture-button is-icon" aria-label="Previous step" disabled={!hasBack} onClick={() => replay.current?.back()}><ArrowLeft size={17} /></button><button className="tk-capture-button is-primary" onClick={next}>{(!watch && step?.finishOnSuccess) || (last && (!step?.nextStepId || watch)) ? "Finish" : "Next"}<ArrowRight size={16} /></button></div>
      </>}
    </section>;
  return <div className={`tk-capture tk-capture-player ${className}`}>
    <header className="tk-capture-player-header"><div><span className="tk-capture-eyebrow">Tourkit · Interactive tutorial</span><h1>{capture.title}</h1></div><button className="tk-capture-button" onClick={reset}><RotateCcw size={15} /> Reset</button></header>
    {step && <CaptureReplaySurface ref={replay} capture={capture} viewport={viewport} stepIndex={stepIndex} autoAdvance={!watch && !complete}
      lesson={complete ? undefined : lesson} onStepChange={changed} onWarning={setNotice} onFiles={setFiles} onComplete={() => { setComplete(true); setWatch(false); run.completed(); }} />}
    {complete && lesson}
    {files.size > 0 && <section className="tk-capture-reference" aria-label="Practice files">
      <strong>Practice files</strong>
      {Array.from(files, ([name, content]) => <details key={name}><summary>{name}</summary>
        <pre style={{whiteSpace:"pre-wrap", overflowWrap:"anywhere"}}>{content}</pre>
        <button className="tk-capture-button" onClick={() => downloadCaptureFile(new Blob([content], {type:"text/plain;charset=utf-8"}), name)}>Download {name}</button>
      </details>)}
    </section>}
    {!complete && step?.screenshot && <details key={step.id} className="tk-capture-reference" onToggle={event => { if (event.currentTarget.open) setWatch(false); }}>
      <summary>View recorded screenshot</summary>
      <figure>
        <img loading="lazy" src={step.screenshot.dataUrl} alt={step.screenshot.alt} />
        <figcaption>{step.screenshot.caption || "Recorded appearance. This image may show the result after the action."}</figcaption>
      </figure>
    </details>}
    <footer className="tk-capture-player-footer">Captured interface · Interactions follow the recorded workflow</footer>
  </div>;
}
