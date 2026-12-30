"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { browserCaptureLesson } from "../browser-capture/lesson";
import { namedRoutes } from "../browser-capture/practice";
import { canResumeCaptureAt } from "../browser-capture/resume";
import type { BrowserCapturePackage } from "../browser-capture/types";
import type { TutorialLessonStep } from "../core/lesson";
import { tutorialProgressPosition } from "../core/lesson-revision";
import type { TutorialMode } from "../core/schema";
import type { TutorialProgressStore } from "../player/progress";

export interface CaptureScore { /** Scored steps done right on the first try. */ correct: number; /** Scored steps on the path taken. */ total: number }

export interface CaptureProgressOptions {
  /** How the lesson opens. The learner can still switch between Practice and Watch. */
  mode?: TutorialMode;
  /**
   * Keeps an interrupted Practice run, under the capture's ID, and opens there
   * next time. Omitted, nothing is stored. Finishing or resetting clears the
   * record. The store given at mount is used for the whole run: give the
   * player a new `key` when the learner or the lesson changes.
   */
  progressStore?: TutorialProgressStore;
  /** Each step shown, the first included. `index` counts published steps from 0. */
  onStepChange?: (step: TutorialLessonStep, index: number) => void;
  /**
   * `autoplay` when Watch moved the lesson through any step of this run. The
   * score is given for a whole Practice run of a lesson with scored steps.
   */
  onComplete?: (mode: TutorialMode, score?: CaptureScore) => void;
}

/** The step an interrupted run reopens at, or undefined to start at the beginning. */
export function captureResumeStepId(capture: BrowserCapturePackage, { mode, progressStore }: CaptureProgressOptions): string | undefined {
  if (!progressStore || mode === "autoplay") return undefined;
  const saved = progressStore.read(capture.id, "practice", browserCaptureLesson(capture));
  // The step was removed. What comes before it in the list may be on a branch the learner never took.
  if (saved?.resolution === "earlier-step" && capture.steps.some((step) => !step.disabled && namedRoutes(step).length)) return undefined;
  // Later edits may have made this step depend on an answer nobody has given yet.
  return saved && canResumeCaptureAt(capture, saved.stepId) ? saved.stepId : undefined;
}

export function useCaptureProgress({ capture, stepIndex, watching, mode = "practice", progressStore, onStepChange, onComplete }: CaptureProgressOptions & {
  capture: BrowserCapturePackage;
  /** Position in `capture.steps`. */
  stepIndex: number;
  watching: boolean;
}) {
  const [store] = useState(() => progressStore);
  const lesson = useMemo(() => browserCaptureLesson(capture), [capture]);
  // As in TutorialPlayer, a run opened in Watch leaves an interrupted Practice run alone.
  const run = useRef({ stepIndex, watched: false, stored: mode !== "autoplay", whole: capture.steps[stepIndex]?.id === lesson.startStepId, tries: new Map<string, boolean>() });

  const stepShown = useEffectEvent(() => {
    const moved = run.current.stepIndex !== stepIndex;
    run.current.stepIndex = stepIndex;
    if (moved && watching) run.current.watched = true;
    const stepId = capture.steps[stepIndex]?.id;
    const index = lesson.steps.findIndex((step) => step.id === stepId);
    if (index < 0) return;
    onStepChange?.(lesson.steps[index]!, index);
    if (!store || !run.current.stored || watching || run.current.watched) return;
    if (stepId === lesson.startStepId) store.clear(capture.id);
    // Otherwise the last step that can be reopened stays saved. The store never resumes at the first listed step.
    else if (index > 0 && canResumeCaptureAt(capture, stepId!)) {
      store.save(capture.id, { ...tutorialProgressPosition(lesson, index), mode: "practice", aliases: {}, savedAt: Date.now() });
    }
  });
  useEffect(() => { stepShown(); }, [stepIndex]);

  return {
    /** Only the first try on a scored step counts. */
    tried(stepId: string, right: boolean) {
      if (!run.current.tries.has(stepId)) run.current.tries.set(stepId, right);
    },
    completed(): CaptureScore | undefined {
      const { watched, stored, whole, tries } = run.current;
      const finished = watching || watched ? "autoplay" : "practice";
      if (stored || finished === "practice") store?.clear(capture.id);
      const score = finished === "practice" && whole && tries.size ? { correct: [...tries.values()].filter(Boolean).length, total: tries.size } : undefined;
      if (score) onComplete?.(finished, score);
      else onComplete?.(finished);
      return score;
    },
    /** Reset and "Practice again" begin a new Practice run. */
    restarted() {
      store?.clear(capture.id);
      run.current = { ...run.current, watched: false, stored: true, whole: true, tries: new Map() };
    },
  };
}
