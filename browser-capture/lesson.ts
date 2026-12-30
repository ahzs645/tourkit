import type { TutorialLesson, TutorialLessonStep } from "../core/lesson";
import { deriveTutorialLessonRevision } from "../core/lesson-revision";
import { publishedScreenshot } from "../core/screenshot";
import { entryStep } from "./practice";
import type { BrowserCapturePackage } from "./types";

/** The shared view of a captured lesson: the steps a learner can reach, without the recording. */
export function browserCaptureLesson(capture: BrowserCapturePackage): TutorialLesson<"capture"> {
  const steps = capture.steps.filter((step) => !step.disabled).map((step): TutorialLessonStep => ({
    id: step.id,
    title: step.title,
    instructions: step.instruction,
    ...(step.target?.label ? { targetLabel: step.target.label } : {}),
    ...(step.screenshot ? { screenshot: publishedScreenshot(step.screenshot) } : {}),
    completion: step.action === "continue" ? "continue" : "outcome",
  }));
  return {
    kind: "capture", id: capture.id, title: capture.title,
    revision: deriveTutorialLessonRevision(steps.map((step) => step.id)),
    startStepId: capture.steps[entryStep(capture)]?.id, steps,
  };
}
