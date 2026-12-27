"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, RotateCcw } from "lucide-react";
import { screenshotHotspots, type ScreenshotWalkthrough } from "../browser-capture/screenshot-walkthrough";
import { ScreenshotFrame } from "./screenshot-frame";
import "./capture-studio.css";

export function ScreenshotWalkthroughPlayer({ lesson, className = "", initialStepId }: { lesson: ScreenshotWalkthrough; className?: string; initialStepId?: string }) {
  const [index, setIndex] = useState(() => Math.max(0, lesson.steps.findIndex((step) => step.id === initialStepId)));
  const [history, setHistory] = useState<number[]>([]);
  const [complete, setComplete] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  const step = lesson.steps[index]!;
  const hotspots = screenshotHotspots(step);
  const screenshot = step.frameId ? lesson.frames[step.frameId] : undefined;
  const last = index === lesson.steps.length - 1;
  useEffect(() => { if (focusHeading.current) { heading.current?.focus({ preventScroll: true }); focusHeading.current = false; } }, [index, complete]);
  const next = (destination?: string | null) => {
    const branch = typeof destination === "string" ? lesson.steps.findIndex((candidate) => candidate.id === destination) : -1;
    focusHeading.current = true;
    if (destination === null || (branch < 0 && last)) setComplete(true);
    else if (branch !== index) { setHistory([...history, index]); setIndex(branch < 0 ? index + 1 : branch); }
  };
  const back = () => { const previous = history.at(-1); if (previous !== undefined) { focusHeading.current = true; setHistory(history.slice(0, -1)); setIndex(previous); } };
  const reset = () => { focusHeading.current = true; setHistory([]); setIndex(0); setComplete(false); };

  const guidance = <section className="tk-capture-lesson-card" aria-live="polite">
      {complete ? <><span className="tk-capture-complete-icon"><Check size={22} /></span><div className="tk-capture-lesson-copy"><h2 ref={heading} tabIndex={-1}>Walkthrough complete</h2></div><button type="button" className="tk-capture-button is-primary" onClick={reset}>Practice again</button></> : <>
        <div className="tk-capture-step-number" aria-hidden="true">{index + 1}</div>
        <div className="tk-capture-lesson-copy"><span className="tk-capture-eyebrow">Step {index + 1} of {lesson.steps.length}</span><h2 ref={heading} tabIndex={-1}>{step.title}</h2><p>{step.instruction}</p>
          {hotspots.length > 1 && <div className="tk-screenshot-choices">{hotspots.map((hotspot, number) => <button key={hotspot.id} type="button" className="tk-capture-button" onClick={() => next(hotspot.destination)}>{number + 1}. {hotspot.label}</button>)}</div>}
        </div>
        <div className="tk-capture-lesson-actions">
          <button type="button" className="tk-capture-button is-icon" aria-label="Previous step" disabled={!history.length} onClick={back}><ArrowLeft size={17} /></button>
          <button type="button" className="tk-capture-button is-primary" onClick={() => next()}>{last ? "Finish" : "Next"}<ArrowRight size={16} /></button>
        </div>
      </>}
    </section>;
  return <div className={`tk-capture tk-capture-player tk-screenshot-player ${className}`}>
    <header className="tk-capture-player-header"><h1>{lesson.title}</h1><button type="button" className="tk-capture-button" onClick={reset}><RotateCcw size={15} /> Reset</button></header>
    {screenshot && <div className="tk-screenshot-player-stage"><ScreenshotFrame screenshot={screenshot} hotspots={complete ? undefined : hotspots}
      zoom={step.zoom} focus={step.focus ?? hotspots[0]?.point} onActivate={complete ? undefined : (hotspot) => next(hotspot.destination)}
      lesson={complete ? undefined : guidance} /></div>}
    {(!screenshot || complete) && guidance}
  </div>;
}
