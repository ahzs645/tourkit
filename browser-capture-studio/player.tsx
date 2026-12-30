"use client";

import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { captureFileName, downloadCaptureFile } from "./model";
import { entryStep, followingStep } from "../browser-capture/practice";
import { Download, RotateCcw } from "lucide-react";
import { captureResultsFile } from "../browser-capture/results";
import { stepClip } from "../browser-capture/media";
import { canResumeCaptureAt } from "../browser-capture/resume";
import { captureLanguages, capturePlayerWords, captureStrings, CAPTURE_PLAYER_TEXT, translateBrowserCapture } from "../browser-capture/translation";
import type { BrowserCapturePackage } from "../browser-capture/types";
import { languageName, textDirection } from "../core/translation";
import { captureResumeStepId, useCaptureProgress, type CaptureProgressOptions, type CaptureScore } from "./use-capture-progress";
import { STEP_BUTTON_STYLE, StepCard, StepCardStatus, stepCardHeading, StepCompleteCard, StepReadingTime } from "../player/step-card";
import { formatTutorialLabel, type TutorialPlayerLabels } from "../player/types";
import { ClipPlayer, useMediaUrl } from "./clip-player";
import { CaptureReplaySurface, type CaptureReplaySurfaceHandle } from "./replay-surface";
import "./capture-studio.css";

export interface BrowserCapturePlayerProps extends CaptureProgressOptions {
  capture: BrowserCapturePackage;
  viewport?: Pick<BrowserCapturePackage["viewport"], "width" | "height">;
  className?: string;
  /** Opens here instead of at a saved step. */
  initialStepId?: string;
  /** Opens in this language if the lesson has it; the learner can choose another. Defaults to the language it was written in. */
  language?: string;
  /** Words on the step card, for localisation; the live player takes the same set. Unset keys follow the lesson's language. */
  labels?: Partial<TutorialPlayerLabels>;
}

const PHONE_SCREEN_HEIGHT = 480;

/** How long Watch leaves each step up. */
const WATCH_STEP_MS = 3_500;

/** A standalone learner view. No authoring controls or application scripts. */
export function BrowserCapturePlayer({ capture: source, viewport, className = "", initialStepId, language: openIn, labels: labelOverrides, ...progress }: BrowserCapturePlayerProps): ReactElement {
  const languages = useMemo(() => captureLanguages(source), [source]);
  const [chosen, setChosen] = useState(openIn);
  const language = chosen !== undefined && languages.includes(chosen) ? chosen : languages[0]!;
  const capture = useMemo(() => translateBrowserCapture(source, language), [source, language]);
  const { labels: ownLabels, say } = useMemo(() => capturePlayerWords(captureStrings(source, language)), [source, language]);
  const labels = { ...ownLabels, ...labelOverrides };
  const written = { lang: language, dir: textDirection(language) };
  const active = useMemo(() => capture.steps.map((step, index) => step.disabled ? -1 : index).filter((index) => index >= 0), [capture.steps]);
  const [stepIndex, setStepIndex] = useState(() => {
    const openAt = initialStepId ?? captureResumeStepId(capture, progress);
    const initial = capture.steps.findIndex((step) => step.id === openAt);
    return initial < 0 ? entryStep(capture) : active.find((index) => index >= initial) ?? active.at(-1) ?? 0;
  });
  const [hasBack, setHasBack] = useState(false);
  const [watch, setWatch] = useState(progress.mode === "autoplay");
  const [complete, setComplete] = useState(false);
  const [score, setScore] = useState<CaptureScore>();
  const [shown, setShown] = useState<string>();
  const [room, setRoom] = useState<number>();
  const [files, setFiles] = useState<ReadonlyMap<string,string>>(new Map());
  const [notice, setNotice] = useState("");
  /** Steps whose clip has played, so returning to a question does not play it again. */
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const run = useCaptureProgress({ ...progress, capture, source, stepIndex, watching: watch });
  const replay = useRef<CaptureReplaySurfaceHandle>(null);
  // The pressed button goes away with its card, so the next card's title takes the focus.
  const heading = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  const step = capture.steps[stepIndex];
  const video = stepClip(capture, step);
  const url = useMediaUrl(video?.media);
  const playing = Boolean(video && !complete && !seen.has(step!.id));
  const [moved, setMoved] = useState(false);
  const clipDone = (id: string) => { focusHeading.current = true; setMoved(true); setSeen((ids) => new Set(ids).add(id)); };
  useEffect(() => { if (focusHeading.current && !playing) { focusHeading.current = false; heading.current?.focus({ preventScroll: true }); } }, [complete, playing]);
  // Feedback belongs to its question, so it has no number of its own.
  const counted = active.filter((index) => capture.steps[index]!.scene?.kind !== "feedback");
  const position = Math.max(0, counted.findLastIndex((index) => index <= stepIndex));
  const last = followingStep(capture.steps, stepIndex) < 0;
  const unaided = !watch && !complete && shown !== step?.id && step?.action !== "continue" && (step?.scored || step?.scene?.kind === "question");
  // Text written in Studio wraps to the space there is. A recorded page can only be scaled down.
  const writtenOnly = active.every((index) => capture.steps[index]!.scene);
  const mixed = !writtenOnly && active.some((index) => capture.steps[index]!.scene);
  const wrapped = writtenOnly && room !== undefined && room < capture.viewport.width
    ? { width: room, height: room < 620 ? Math.min(PHONE_SCREEN_HEIGHT, capture.viewport.height) : capture.viewport.height } : undefined;
  // The page shows a written step's instructions, except where it is too small to read.
  const onPage = step?.scene && (writtenOnly || (room ?? capture.viewport.width) >= 620);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!(writtenOnly || mixed) || !container.current) return;
    const observer = new ResizeObserver(([entry]) => { if (entry!.contentRect.width > 0) setRoom(Math.floor(entry!.contentRect.width / 20) * 20); });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [writtenOnly, mixed]);
  const next = () => replay.current?.next();
  useEffect(() => {
    if (!watch || complete || playing) return;
    const timer = setTimeout(next, WATCH_STEP_MS);
    return () => clearTimeout(timer);
  }, [watch, complete, playing, stepIndex]);
  const reset = () => {
    run.restarted();
    setComplete(false); setScore(undefined); setShown(undefined); setWatch(false); setNotice(""); setHasBack(false); setSeen(new Set()); replay.current?.reset();
  };
  const speak = (next: string) => {
    // A new language rebuilds the pages it changes. What was typed so far goes with them, so start over where that matters.
    if (!complete && step && !canResumeCaptureAt(source, step.id)) reset();
    setChosen(next); setNotice("");
  };
  const changed = (index: number) => {
    setMoved(true);
    // A feedback clip explains this answer, so it plays each time someone comes for it.
    const next = capture.steps[index];
    if (next?.scene?.kind === "feedback") setSeen((ids) => new Set([...ids].filter((id) => id !== next.id)));
    setStepIndex(index); setNotice(""); setShown(undefined); setHasBack(replay.current?.canGoBack() ?? false);
  };

  if (!active.length) return <div className={`tk-capture tk-capture-player ${className}`}><div className="tk-capture-anchored-card is-lesson">
    <StepCard labels={labels} heading="" title="No published steps" body="Open this recording in Capture Studio and include at least one step in the tutorial." />
  </div></div>;

  const finishes = (!watch && step?.finishOnSuccess) || (last && (!step?.nextStepId || watch));
  const results = complete && source.resultsFile ? run.results() : undefined;
  const lesson = complete ? <StepCompleteCard {...written} labels={labels} score={score} titleRef={heading} aria-live="polite" onPracticeAgain={() => { focusHeading.current = true; reset(); }}
    after={results && <><button type="button" style={STEP_BUTTON_STYLE} onClick={() => downloadCaptureFile(new Blob([captureResultsFile([results])], { type: "application/json" }), captureFileName(source.title, "-results.json"))}><Download size={14} /> {say(CAPTURE_PLAYER_TEXT.saveResults)}</button>
      <p className="tk-capture-results-note">{say(CAPTURE_PLAYER_TEXT.resultsNote)}</p></>} /> : <StepCard
    labels={labels} {...written} aria-live="polite" aria-label={`${capture.title}: ${formatTutorialLabel(say(CAPTURE_PLAYER_TEXT.step), { current: position + 1 })}`} data-tutorial-step={step?.id}
    heading={stepCardHeading(labels, watch ? "autoplay" : "practice", { current: position + 1, total: counted.length })}
    title={step?.title ?? ""} titleRef={heading} body={onPage ? unaided ? labels.chooseAnswer : "" : step?.instruction ?? ""}
    notice={<>
      {notice && <div role="status" className="tk-capture-player-notice">{say(notice)} <button type="button" style={STEP_BUTTON_STYLE} onClick={() => replay.current?.retry()}>{labels.retry}</button></div>}
      {video && <div className="tk-clip-again"><button type="button" style={STEP_BUTTON_STYLE} onClick={() => { setMoved(true); setSeen((ids) => new Set([...ids].filter((id) => id !== step!.id))); }}><RotateCcw size={14} /> {say(CAPTURE_PLAYER_TEXT.again)}</button></div>}
      {watch && <><StepCardStatus>{labels.watchPacing}</StepCardStatus><StepReadingTime key={stepIndex} durationMs={WATCH_STEP_MS} labels={labels} /></>}
    </>}
    controls={{
      previous: { onPress: () => replay.current?.back(), disabled: !hasBack },
      playback: { action: watch ? "pause" : "watch", onPress: () => setWatch((value) => !value) },
      ...(unaided ? { onShow: () => { run.tried(step!.id, false); run.moved({ step: step!.id, right: false, shown: true }); setShown(step!.id); } } : { next: { onPress: next, finish: finishes } }),
    }}
  />;
  return <div ref={container} className={`tk-capture tk-capture-player ${className}`}>
    <header className="tk-capture-player-header" {...written}><div><span className="tk-capture-eyebrow">{say(CAPTURE_PLAYER_TEXT.kind)}</span><h1>{capture.title}</h1></div>
      <div className="tk-capture-player-tools">
        {languages.length > 1 && <select className="tk-capture-button" aria-label={say(CAPTURE_PLAYER_TEXT.language)} value={language} onChange={(event) => speak(event.target.value)}>
          {languages.map((item) => <option key={item} value={item} lang={item}>{languageName(item)}</option>)}</select>}
        <button className="tk-capture-button" onClick={reset}><RotateCcw size={15} /> {say(CAPTURE_PLAYER_TEXT.reset)}</button>
      </div></header>
    <div className="tk-capture-clip-stage">{playing && <ClipPlayer key={step!.id} {...video!} {...video!.clip} url={url} say={say} takeFocus={moved} onDone={() => clipDone(step!.id)} />}
    {step && <div className={playing ? "tk-capture-behind-clip" : undefined} inert={playing}><CaptureReplaySurface ref={replay} capture={capture} viewport={viewport ?? wrapped} stepIndex={stepIndex} autoAdvance={!watch && !complete && !playing} targetHidden={Boolean(unaided)}
      lesson={complete || playing ? undefined : lesson} onStepChange={changed} onWarning={setNotice} onReady={() => setHasBack(replay.current?.canGoBack() ?? false)} onFiles={setFiles}
      onAttempt={(tried, right) => run.tried(tried.id, right)} onMove={run.moved} onComplete={() => { focusHeading.current = true; setComplete(true); setWatch(false); setScore(run.completed()); }} /></div>}</div>
    {complete && <div className="tk-capture-anchored-card is-lesson">{lesson}</div>}
    {files.size > 0 && <section className="tk-capture-reference" aria-label={say(CAPTURE_PLAYER_TEXT.files)} {...written}>
      <strong>{say(CAPTURE_PLAYER_TEXT.files)}</strong>
      {Array.from(files, ([name, content]) => <details key={name}><summary>{name}</summary>
        <pre style={{whiteSpace:"pre-wrap", overflowWrap:"anywhere"}}>{content}</pre>
        <button className="tk-capture-button" onClick={() => downloadCaptureFile(new Blob([content], {type:"text/plain;charset=utf-8"}), name)}>{formatTutorialLabel(say(CAPTURE_PLAYER_TEXT.download), { name })}</button>
      </details>)}
    </section>}
    {!complete && step?.screenshot && !step.clip && <details key={step.id} className="tk-capture-reference" {...written} onToggle={event => { if (event.currentTarget.open) setWatch(false); }}>
      <summary>{say(CAPTURE_PLAYER_TEXT.screenshot)}</summary>
      <figure>
        <img loading="lazy" src={step.screenshot.dataUrl} alt={step.screenshot.alt} />
        <figcaption>{step.screenshot.caption || say(CAPTURE_PLAYER_TEXT.screenshotNote)}</figcaption>
      </figure>
    </details>}
    <footer className="tk-capture-player-footer" {...written}>{say(CAPTURE_PLAYER_TEXT.footer)}</footer>
  </div>;
}
