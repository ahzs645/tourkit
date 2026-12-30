import type { TutorialLesson } from "./lesson";
import type { TutorialManifest } from "./schema";

/** A lesson a position is resolved against: a manifest, or any object with its chapters and optional revision, or the shared `TutorialLesson` view of either format. */
export type TutorialProgressLesson = (Pick<TutorialManifest, "chapters"> & { revision?: string }) | Pick<TutorialLesson, "steps" | "revision">;

/**
 * A lesson revision identifies the ordered steps that saved progress refers
 * to. An author can set `manifest.revision` explicitly (for example to
 * signal that a step's meaning changed while its ID stayed the same);
 * otherwise the revision is derived from the ordered step IDs, so inserting,
 * removing or reordering a step produces a new revision while editing text
 * does not.
 */
export function tutorialLessonStepIds(lesson: Pick<TutorialManifest, "chapters"> | Pick<TutorialLesson, "steps">): string[] {
  const steps: readonly { id: string }[] = "chapters" in lesson ? lesson.chapters.flatMap((chapter) => chapter.steps) : lesson.steps;
  return steps.map((step) => step.id);
}

/** Prefix of a revision derived from step IDs, distinguishing it from an authored one. */
export const DERIVED_TUTORIAL_REVISION_PREFIX = "steps-";

export function deriveTutorialLessonRevision(stepIds: readonly string[]): string {
  // cyrb53: a small, stable 53-bit string hash. This is an identity for
  // comparing two step lists, not a security boundary.
  const text = JSON.stringify(stepIds);
  let h1 = 0xdeadbeef ^ stepIds.length;
  let h2 = 0x41c6ce57 ^ stepIds.length;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return `${DERIVED_TUTORIAL_REVISION_PREFIX}${stepIds.length}-${hash.toString(36)}`;
}

/** The authored revision when present, otherwise one derived from the ordered step IDs. */
export function tutorialLessonRevision(lesson: TutorialProgressLesson): string {
  return lesson.revision ?? deriveTutorialLessonRevision(tutorialLessonStepIds(lesson));
}

/** A place in a lesson that survives later revisions of it. */
export interface TutorialProgressPosition {
  /** Stable ID of the step reached. */
  stepId: string;
  /** Revision of the lesson the position was saved against (`tutorialLessonRevision`). */
  revision: string;
  /** 0-based position of `stepId` in that revision. Display only; resuming uses the ID. */
  stepIndex: number;
  /** IDs of the steps before `stepId` in that revision, in lesson order: the fallback when `stepId` is removed. */
  previousStepIds: string[];
}

/** The position of `stepIndex` in `lesson`, ready to save. */
export function tutorialProgressPosition(lesson: TutorialProgressLesson, stepIndex: number): TutorialProgressPosition {
  const stepIds = tutorialLessonStepIds(lesson);
  if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= stepIds.length) {
    throw new RangeError(`Step ${stepIndex} is not in this lesson.`);
  }
  return {
    stepId: stepIds[stepIndex],
    revision: tutorialLessonRevision(lesson),
    stepIndex,
    previousStepIds: stepIds.slice(0, stepIndex),
  };
}
