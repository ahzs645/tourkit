import { tutorialLessonRevision, tutorialLessonStepIds } from "../core/lesson-revision";
import { TutorialModeSchema, type TutorialManifest } from "../core/schema";
import { browserTutorialStorage, createTutorialStorageChannel, tutorialStorageKey, type TutorialStorageOptions } from "../shared/storage";
import type { TutorialMode } from "./types";

/**
 * Mid-run progress persistence, the way multi-page onboarding flows keep their
 * place: a reload or navigation resumes the learner at the step they were on
 * instead of restarting at step one. sessionStorage scopes it to the tab, and
 * finishing or explicitly stopping a tutorial clears it — resuming only ever
 * happens for a run that was interrupted, never one the learner ended.
 *
 * A position is the stable step ID plus the lesson revision it was saved
 * against, never a bare step number: a later revision of the lesson may
 * insert, remove or reorder steps. On resume, the same step is found by ID
 * wherever it now is; a removed step falls back to the nearest earlier step
 * that still exists, or to the start of the lesson. A learner is never put
 * on a different step that happens to share the old number.
 */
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

export interface TutorialSavedProgress extends TutorialProgressPosition {
  /** Launch mode; saved progress from a different mode is ignored. */
  mode: TutorialMode;
  /** Alias snapshot so later steps' {$ref} arguments survive the reload. */
  aliases: Record<string, unknown>;
  /** Epoch ms of the last save. */
  savedAt?: number;
}

/**
 * How a saved position maps onto the current lesson:
 * - `same-revision`: the lesson is unchanged;
 * - `step-moved`: the lesson changed, the saved step still exists;
 * - `earlier-step`: the saved step was removed, so the run resumes at the nearest earlier step that remains;
 * - `migrated`: a step-number record from an older Tourkit, mapped because the host vouched for its revision.
 */
export type TutorialResumeResolution = "same-revision" | "step-moved" | "earlier-step" | "migrated";

/** Saved progress resolved against the current lesson. */
export interface TutorialResumePoint {
  /** 0-based index of the resume step in the current lesson. */
  stepIndex: number;
  /** ID of the resume step in the current lesson. */
  stepId: string;
  mode: TutorialMode;
  aliases: Record<string, unknown>;
  savedAt?: number;
  resolution: TutorialResumeResolution;
  /** Revision the progress was saved against; undefined for a migrated step-number record. */
  savedRevision?: string;
}

/** The lesson a position is resolved against: a manifest, or any object with its chapters and optional revision. */
export type TutorialProgressLesson = Pick<TutorialManifest, "chapters"> & { revision?: string };

export interface TutorialProgressStoreOptions extends TutorialStorageOptions {
  /**
   * Records written before positions carried a step ID hold only a step
   * number, which is meaningful only for the exact lesson revision it was
   * saved against. Return that revision when the host can prove it (for
   * example, the lesson has not changed since the older build shipped); the
   * number is then mapped to the step ID. Otherwise such a record never
   * resumes: the run starts at the beginning, and completion records, which
   * are stored separately, are unaffected.
   */
  legacyRevision?: (tutorialId: string) => string | undefined;
}

const RECORD_VERSION = 2;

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

type StoredRecord =
  | { kind: "current"; record: TutorialSavedProgress }
  | { kind: "legacy"; stepIndex: number; mode: TutorialMode; aliases: Record<string, unknown>; savedAt?: number };

const isMode = (value: unknown): value is TutorialMode => TutorialModeSchema.options.includes(value as TutorialMode);
const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === "string");

function parseStoredRecord(raw: string | null): StoredRecord | null {
  if (!raw) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const value = parsed as Record<string, unknown>;
  if (!isMode(value.mode)) return null;
  const aliases = value.aliases && typeof value.aliases === "object" && !Array.isArray(value.aliases)
    ? value.aliases as Record<string, unknown>
    : {};
  const savedAt = typeof value.savedAt === "number" && Number.isFinite(value.savedAt) ? value.savedAt : undefined;
  if (typeof value.stepId === "string" && value.stepId && typeof value.revision === "string" && value.revision) {
    return {
      kind: "current",
      record: {
        stepId: value.stepId,
        revision: value.revision,
        stepIndex: Number.isInteger(value.stepIndex) && (value.stepIndex as number) >= 0 ? value.stepIndex as number : 0,
        previousStepIds: isStringArray(value.previousStepIds) ? value.previousStepIds : [],
        mode: value.mode,
        aliases,
        savedAt,
      },
    };
  }
  // Tourkit before step IDs: { stepIndex, mode, aliases, savedAt }.
  if (value.stepId === undefined && Number.isInteger(value.stepIndex)) {
    return { kind: "legacy", stepIndex: value.stepIndex as number, mode: value.mode, aliases, savedAt };
  }
  return null;
}

/**
 * Resolve a stored record against the current lesson. Returns null when there
 * is nothing safe to resume beyond the first step.
 */
function resolveStoredRecord(
  stored: StoredRecord,
  lesson: TutorialProgressLesson,
  vouchedLegacyRevision: string | undefined,
): TutorialResumePoint | null {
  const stepIds = tutorialLessonStepIds(lesson);
  const revision = tutorialLessonRevision(lesson);
  if (stored.kind === "legacy") {
    // A step number means nothing without the revision it counted: map it only
    // when the host proves the lesson is the one it was saved against.
    if (vouchedLegacyRevision === undefined || vouchedLegacyRevision !== revision) return null;
    if (stored.stepIndex <= 0 || stored.stepIndex >= stepIds.length) return null;
    return {
      stepIndex: stored.stepIndex, stepId: stepIds[stored.stepIndex], mode: stored.mode,
      aliases: stored.aliases, savedAt: stored.savedAt, resolution: "migrated",
    };
  }
  const { record } = stored;
  let resolution: TutorialResumeResolution = record.revision === revision ? "same-revision" : "step-moved";
  let index = stepIds.indexOf(record.stepId);
  if (index === -1) {
    resolution = "earlier-step";
    for (let previous = record.previousStepIds.length - 1; previous >= 0 && index === -1; previous -= 1) {
      index = stepIds.indexOf(record.previousStepIds[previous]);
    }
  }
  // Index 0 is the start of the lesson: nothing to resume.
  if (index <= 0) return null;
  return {
    stepIndex: index, stepId: stepIds[index], mode: record.mode, aliases: record.aliases,
    savedAt: record.savedAt, resolution, savedRevision: record.revision,
  };
}

export function createTutorialProgressStore(options: TutorialProgressStoreOptions = {}) {
  const keyPrefix = tutorialStorageKey("progress:", options.namespace);
  const channel = createTutorialStorageChannel(options.storage ?? (() => browserTutorialStorage("sessionStorage")), (changed) => changed === null || changed.startsWith(keyPrefix));
  const stored = (tutorialId: string): StoredRecord | null => {
    try { return parseStoredRecord(channel.storage()?.getItem(keyPrefix + tutorialId) ?? null); }
    catch { return null; }
  };

  /**
   * The point to resume an interrupted run of `lesson` in `mode`, resolved by
   * step ID against the lesson's current revision; null when the saved run
   * used another mode or nothing past the first step can be resumed safely.
   */
  function read(tutorialId: string, mode: TutorialMode, lesson: TutorialProgressLesson): TutorialResumePoint | null {
    if (!lesson || !Array.isArray(lesson.chapters)) return null;
    const record = stored(tutorialId);
    if (!record) return null;
    const recordMode = record.kind === "current" ? record.record.mode : record.mode;
    if (recordMode !== mode) return null;
    let vouched: string | undefined;
    if (record.kind === "legacy") {
      try { vouched = options.legacyRevision?.(tutorialId); } catch { vouched = undefined; }
    }
    return resolveStoredRecord(record, lesson, vouched);
  }

  /**
   * Launcher-side peek at an interrupted run without the lesson: the step
   * reached when it was saved (for "In progress — step N") and its mode. A
   * step-number record from an older Tourkit is reported only when the store
   * has a `legacyRevision` to resolve it with; otherwise it can never resume.
   */
  function peek(tutorialId: string): { stepIndex: number; mode: TutorialMode; stepId?: string; revision?: string } | null {
    const record = stored(tutorialId);
    if (!record) return null;
    if (record.kind === "legacy") {
      if (!options.legacyRevision || record.stepIndex <= 0) return null;
      return { stepIndex: record.stepIndex, mode: record.mode };
    }
    const { stepIndex, mode, stepId, revision } = record.record;
    if (stepIndex <= 0) return null;
    return { stepIndex, mode, stepId, revision };
  }

  function save(tutorialId: string, progress: TutorialSavedProgress): void {
    // A bare step number is the defect this format replaces; refuse it loudly.
    if (typeof progress.stepId !== "string" || !progress.stepId || typeof progress.revision !== "string" || !progress.revision) {
      throw new TypeError("Saved tutorial progress needs a step ID and lesson revision; build it with tutorialProgressPosition.");
    }
    const { stepId, revision, stepIndex, previousStepIds, mode, aliases, savedAt } = progress;
    try {
      const storage = channel.storage();
      if (!storage) return;
      storage.setItem(keyPrefix + tutorialId, JSON.stringify({ version: RECORD_VERSION, stepId, revision, stepIndex, previousStepIds, mode, aliases, savedAt }));
      channel.notify(keyPrefix + tutorialId, storage);
    } catch {
      // Quota or serialization problems must never break a running tutorial.
    }
  }

  function clear(tutorialId: string): void {
    try {
      const storage = channel.storage();
      if (!storage) return;
      storage.removeItem(keyPrefix + tutorialId);
      channel.notify(keyPrefix + tutorialId, storage);
    } catch {
      // Ignore.
    }
  }


  return { read, peek, save, clear, subscribe: channel.subscribe };
}

export type TutorialProgressStore = ReturnType<typeof createTutorialProgressStore>;
export const defaultTutorialProgressStore = createTutorialProgressStore();
export const readTutorialProgress = defaultTutorialProgressStore.read;
export const peekTutorialProgress = defaultTutorialProgressStore.peek;
export const saveTutorialProgress = defaultTutorialProgressStore.save;
export const clearTutorialProgress = defaultTutorialProgressStore.clear;
export const subscribeTutorialProgress = defaultTutorialProgressStore.subscribe;
