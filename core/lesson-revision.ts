import type { TutorialManifest } from "./schema";

/**
 * A lesson revision identifies the ordered steps that saved progress refers
 * to. An author can set `manifest.revision` explicitly (for example to
 * signal that a step's meaning changed while its ID stayed the same);
 * otherwise the revision is derived from the ordered step IDs, so inserting,
 * removing or reordering a step produces a new revision while editing text
 * does not.
 */
export function tutorialLessonStepIds(manifest: Pick<TutorialManifest, "chapters">): string[] {
  return manifest.chapters.flatMap((chapter) => chapter.steps.map((step) => step.id));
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
export function tutorialLessonRevision(manifest: Pick<TutorialManifest, "chapters"> & { revision?: string }): string {
  return manifest.revision ?? deriveTutorialLessonRevision(tutorialLessonStepIds(manifest));
}
