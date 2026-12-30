import { tutorialLessonRevision } from "./lesson-revision";
import type { TutorialManifest, TutorialStepCompletion } from "./schema";
import { publishedScreenshot, type TutorialScreenshot } from "./screenshot";

/** `application` lessons run in the host's own interface; `capture` lessons replay a recorded website. */
export type TutorialLessonKind = "application" | "capture";

export interface TutorialLessonStep {
  id: string;
  title: string;
  instructions: string;
  /** Recorded name of the control. Application steps identify theirs by anchor ID and have no name to show. */
  targetLabel?: string;
  /** Published pixels only, never the original behind a crop or redaction. */
  screenshot?: TutorialScreenshot;
  /** `continue` steps are read; `outcome` steps expect the learner to do something. */
  completion: TutorialStepCompletion;
}

/**
 * What the two lesson formats have in common, for code that lists lessons or
 * tracks progress through them. It is derived from a manifest or a capture
 * package and is never authored, stored or played.
 */
export interface TutorialLesson<Kind extends TutorialLessonKind = TutorialLessonKind> {
  kind: Kind;
  /** Identifies the lesson in progress, completion and library status records. */
  id: string;
  title: string;
  description?: string;
  /** See `tutorialLessonRevision`. */
  revision: string;
  /** Where a run begins: the first step unless the author chose another. Absent when no step is published. */
  startStepId?: string;
  /** Published steps, in order. */
  steps: readonly TutorialLessonStep[];
}

/** The shared view of an application lesson. `browserCaptureLesson` is the counterpart for a capture. */
export function tutorialManifestLesson(manifest: TutorialManifest): TutorialLesson<"application"> {
  const steps = manifest.chapters.flatMap((chapter) => chapter.steps).map((step): TutorialLessonStep => ({
    id: step.id,
    title: step.title ?? step.overlay.title,
    instructions: step.overlay.body,
    ...(step.screenshot ? { screenshot: publishedScreenshot(step.screenshot) } : {}),
    completion: step.completion ?? "outcome",
  }));
  return {
    kind: "application", id: manifest.id, title: manifest.title,
    ...(manifest.description ? { description: manifest.description } : {}),
    revision: tutorialLessonRevision(manifest), startStepId: steps[0]?.id, steps,
  };
}
