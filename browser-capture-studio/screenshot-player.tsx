"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { screenshotHotspots, type ScreenshotWalkthrough } from "../browser-capture/screenshot-walkthrough";
import { CAPTURE_PLAYER_TEXT, capturePlayerWords, DEFAULT_CAPTURE_LANGUAGE } from "../browser-capture/translation";
import { textDirection } from "../core/translation";
import { STEP_BUTTON_STYLE, StepCard, stepCardHeading, StepCompleteCard } from "../player/step-card";
import { formatTutorialLabel, type TutorialPlayerLabels } from "../player/types";
import { ScreenshotFrame } from "./screenshot-frame";
import "./capture-studio.css";

export function ScreenshotWalkthroughPlayer({ lesson, className = "", initialStepId, labels: labelOverrides }: {
  lesson: ScreenshotWalkthrough;
  className?: string;
  initialStepId?: string;
  /** Words on the step card, for localisation. Unset keys follow the lesson's language. */
  labels?: Partial<TutorialPlayerLabels>;
}) {
  const { labels: ownLabels, say } = capturePlayerWords(lesson.words);
  const labels = { ...ownLabels, ...labelOverrides };
  const written = { lang: lesson.language ?? DEFAULT_CAPTURE_LANGUAGE, dir: textDirection(lesson.language) };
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

  const guidance = complete ? <StepCompleteCard {...written} labels={labels} titleRef={heading} aria-live="polite" onPracticeAgain={reset} /> : <StepCard
    labels={labels} {...written} aria-live="polite" aria-label={`${lesson.title}: ${formatTutorialLabel(say(CAPTURE_PLAYER_TEXT.step), { current: index + 1 })}`} data-tutorial-step={step.id}
    heading={stepCardHeading(labels, "practice", { current: index + 1, total: lesson.steps.length })}
    title={step.title} titleRef={heading} body={step.instruction}
    notice={hotspots.length > 1 && <div className="tk-screenshot-choices">{hotspots.map((hotspot, number) =>
      <button key={hotspot.id} type="button" style={{ ...STEP_BUTTON_STYLE, minHeight: 44, textAlign: "left" }} onClick={() => next(hotspot.destination)}>{number + 1}. {hotspot.label}</button>)}</div>}
    controls={{ previous: { onPress: back, disabled: !history.length }, next: { onPress: () => next(), finish: last } }}
  />;
  return <div className={`tk-capture tk-capture-player tk-screenshot-player ${className}`}>
    <header className="tk-capture-player-header" {...written}><h1>{lesson.title}</h1><button type="button" className="tk-capture-button" onClick={reset}><RotateCcw size={15} /> {say(CAPTURE_PLAYER_TEXT.reset)}</button></header>
    {screenshot && <div className="tk-screenshot-player-stage"><ScreenshotFrame screenshot={screenshot} hotspots={complete ? undefined : hotspots}
      zoom={step.zoom} focus={step.focus ?? hotspots[0]?.point} onActivate={complete ? undefined : (hotspot) => next(hotspot.destination)}
      lesson={complete ? undefined : guidance} /></div>}
    {(!screenshot || complete) && <div className="tk-capture-anchored-card is-lesson">{guidance}</div>}
  </div>;
}
