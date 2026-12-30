"use client";

import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { downloadCaptureFile } from "./model";
import { entryStep } from "../browser-capture/practice";
import { RotateCcw } from "lucide-react";
import type { BrowserCapturePackage } from "../browser-capture/types";
import { captureResumeStepId, useCaptureProgress, type CaptureProgressOptions } from "./use-capture-progress";
import { STEP_BUTTON_STYLE, StepCard, StepCardStatus, stepCardHeading, StepCompleteCard, StepReadingTime } from "../player/step-card";
import { DEFAULT_TUTORIAL_PLAYER_LABELS, type TutorialPlayerLabels } from "../player/types";
import { CaptureReplaySurface, type CaptureReplaySurfaceHandle } from "./replay-surface";
import "./capture-studio.css";

export interface BrowserCapturePlayerProps extends CaptureProgressOptions {
  capture: BrowserCapturePackage;
  viewport?: Pick<BrowserCapturePackage["viewport"], "width" | "height">;
  className?: string;
  /** Opens here instead of at a saved step. */
  initialStepId?: string;
  /** Words on the step card, for localisation; the live player takes the same set. Unset keys keep English. */
  labels?: Partial<TutorialPlayerLabels>;
}

/** How long Watch leaves each step up. */
const WATCH_STEP_MS = 3_500;

/** A standalone learner view. No authoring controls or application scripts. */
export function BrowserCapturePlayer({ capture, viewport, className = "", initialStepId, labels: labelOverrides, ...progress }: BrowserCapturePlayerProps): ReactElement {
  const labels = { ...DEFAULT_TUTORIAL_PLAYER_LABELS, ...labelOverrides };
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
  // The pressed button goes away with its card, so the next card's title takes the focus.
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  useEffect(() => { if (focusHeading.current) { focusHeading.current = false; heading.current?.focus({ preventScroll: true }); } }, [complete]);
  const position = Math.max(0, active.indexOf(stepIndex));
  const step = capture.steps[stepIndex];
  const last = position === active.length - 1;
  const next = () => replay.current?.next();
  useEffect(() => {
    if (!watch || complete) return;
    const timer = setTimeout(next, WATCH_STEP_MS);
    return () => clearTimeout(timer);
  }, [watch, complete, stepIndex]);
  const reset = () => {
    run.restarted();
    setComplete(false); setWatch(false); setNotice(""); setHasBack(false); replay.current?.reset();
  };
  const changed = (index: number) => {
    setStepIndex(index); setNotice(""); setHasBack(replay.current?.canGoBack() ?? false);
  };

  if (!active.length) return <div className={`tk-capture tk-capture-player ${className}`}><div className="tk-capture-anchored-card is-lesson">
    <StepCard labels={labels} heading="" title="No published steps" body="Open this recording in Capture Studio and include at least one step in the tutorial." />
  </div></div>;

  const finishes = (!watch && step?.finishOnSuccess) || (last && (!step?.nextStepId || watch));
  const lesson = complete ? <StepCompleteCard labels={labels} titleRef={heading} aria-live="polite" onPracticeAgain={() => { focusHeading.current = true; reset(); }} /> : <StepCard
    labels={labels} aria-live="polite" aria-label={`${capture.title}: tutorial step ${position + 1}`} data-tutorial-step={step?.id}
    heading={stepCardHeading(labels, watch ? "autoplay" : "practice", { current: position + 1, total: active.length })}
    title={step?.title ?? ""} titleRef={heading} body={step?.instruction ?? ""}
    notice={<>
      {notice && <div role="status" className="tk-capture-player-notice">{notice} <button type="button" style={STEP_BUTTON_STYLE} onClick={() => replay.current?.retry()}>{labels.retry}</button></div>}
      {watch && <><StepCardStatus>{labels.watchPacing}</StepCardStatus><StepReadingTime key={stepIndex} durationMs={WATCH_STEP_MS} /></>}
    </>}
    controls={{
      previous: { onPress: () => replay.current?.back(), disabled: !hasBack },
      playback: { action: watch ? "pause" : "watch", onPress: () => setWatch((value) => !value) },
      next: { onPress: next, finish: finishes },
    }}
  />;
  return <div className={`tk-capture tk-capture-player ${className}`}>
    <header className="tk-capture-player-header"><div><span className="tk-capture-eyebrow">Tourkit · Interactive tutorial</span><h1>{capture.title}</h1></div><button className="tk-capture-button" onClick={reset}><RotateCcw size={15} /> Reset</button></header>
    {step && <CaptureReplaySurface ref={replay} capture={capture} viewport={viewport} stepIndex={stepIndex} autoAdvance={!watch && !complete}
      lesson={complete ? undefined : lesson} onStepChange={changed} onWarning={setNotice} onFiles={setFiles} onComplete={() => { focusHeading.current = true; setComplete(true); setWatch(false); run.completed(); }} />}
    {complete && <div className="tk-capture-anchored-card is-lesson">{lesson}</div>}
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
