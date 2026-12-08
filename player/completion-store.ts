import { TutorialModeSchema } from "../core/schema";
import { browserTutorialStorage, createTutorialStorageChannel, tutorialStorageKey, type TutorialStorageOptions } from "../shared/storage";
import type { TutorialMode } from "./types";

/**
 * Durable completion records, the launcher-side memory that checklist-style
 * onboarding products keep: which tutorials this browser has finished, and
 * when. Unlike mid-run progress (sessionStorage, one tab, cleared on finish),
 * completions live in localStorage so the library and the completion card can
 * show "Completed" and suggest what to try next across sessions.
 *
 * Completion is kept per mode: finishing a lesson in Watch never replaces a
 * Practice completion of the same lesson, or the reverse.
 */
export interface TutorialModeCompletion {
  /** Epoch ms of the latest finish in this mode. */
  completedAt: number;
  /** Lesson revision finished (`tutorialLessonRevision`), when the host supplied it. */
  revision?: string;
}

export interface TutorialCompletionRecord {
  /**
   * Summary for readers that predate per-mode records: the completion of the
   * most demanding mode finished (Practice before Watch), so a later Watch
   * finish does not change it once the lesson has been practised.
   */
  completedAt: number;
  /** Mode of the summary completion. */
  mode: TutorialMode;
  /** Every mode this lesson has been finished in. */
  modes: Partial<Record<TutorialMode, TutorialModeCompletion>>;
}

/** Practice demonstrates the task; Watch only shows it. Other modes follow in schema order. */
const MODE_PRIORITY: readonly TutorialMode[] = [
  "practice",
  ...TutorialModeSchema.options.filter((mode) => mode !== "practice"),
];

const isMode = (value: unknown): value is TutorialMode => TutorialModeSchema.options.includes(value as TutorialMode);
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function summarize(modes: Partial<Record<TutorialMode, TutorialModeCompletion>>): TutorialCompletionRecord | null {
  const mode = MODE_PRIORITY.find((candidate) => modes[candidate]);
  return mode ? { completedAt: modes[mode]!.completedAt, mode, modes } : null;
}

/**
 * Normalize one stored entry. Records written before per-mode completion hold
 * only `{ completedAt, mode }`; they become that mode's completion, so
 * existing learners keep what they finished.
 */
function normalizeRecord(value: unknown): TutorialCompletionRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  const modes: Partial<Record<TutorialMode, TutorialModeCompletion>> = {};
  if (entry.modes && typeof entry.modes === "object" && !Array.isArray(entry.modes)) {
    for (const [mode, completion] of Object.entries(entry.modes as Record<string, unknown>)) {
      if (!isMode(mode) || !completion || typeof completion !== "object") continue;
      const { completedAt, revision } = completion as Record<string, unknown>;
      if (!isTime(completedAt)) continue;
      modes[mode] = typeof revision === "string" && revision ? { completedAt, revision } : { completedAt };
    }
  }
  // The summary fields alone (an older record, or one rewritten by an older
  // cached build that dropped `modes`) still name a finished mode.
  if (isMode(entry.mode) && isTime(entry.completedAt) && !modes[entry.mode]) {
    modes[entry.mode] = { completedAt: entry.completedAt };
  }
  return summarize(modes);
}

export interface TutorialCompletionMarkOptions {
  /** The lesson revision finished, normally `tutorialLessonRevision(manifest)`. */
  revision?: string;
}

/** Without a namespace the store uses the shared `tourkit:completions` key. */
export function createTutorialCompletionStore(options: TutorialStorageOptions = {}) {
  const key = tutorialStorageKey("completions", options.namespace);
  const channel = createTutorialStorageChannel(options.storage ?? (() => browserTutorialStorage("localStorage")), (changed) => changed === null || changed === key);
  function read(): Record<string, TutorialCompletionRecord> {
    try {
      const parsed: unknown = JSON.parse(channel.storage()?.getItem(key) ?? "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const records: Record<string, TutorialCompletionRecord> = {};
      for (const [id, value] of Object.entries(parsed)) {
        const record = normalizeRecord(value);
        if (record) Object.defineProperty(records, id, { value: record, enumerable: true, configurable: true, writable: true });
      }
      return records;
    } catch { return {}; }
  }
  function mark(tutorialId: string, mode: TutorialMode, markOptions: TutorialCompletionMarkOptions = {}): void {
    try {
      const storage = channel.storage();
      if (!storage) return;
      const records = read();
      const completion: TutorialModeCompletion = markOptions.revision ? { completedAt: Date.now(), revision: markOptions.revision } : { completedAt: Date.now() };
      const record = summarize({ ...records[tutorialId]?.modes, [mode]: completion });
      if (!record) return;
      Object.defineProperty(records, tutorialId, { value: record, enumerable: true, configurable: true, writable: true });
      storage.setItem(key, JSON.stringify(records));
      channel.notify(key, storage);
    } catch { /* Storage must not break a finished tutorial. */ }
  }
  function clear(tutorialId?: string): void {
    try {
      const storage = channel.storage();
      if (!storage) return;
      if (tutorialId === undefined) storage.removeItem(key);
      else { const records = read(); delete records[tutorialId]; storage.setItem(key, JSON.stringify(records)); }
      channel.notify(key, storage);
    } catch { /* Optional local persistence. */ }
  }
  return { read, mark, clear, subscribe: channel.subscribe };
}

/** The modes a lesson has been finished in, most demanding first. */
export function tutorialCompletedModes(record: Pick<TutorialCompletionRecord, "modes"> | null | undefined): TutorialMode[] {
  return record ? MODE_PRIORITY.filter((mode) => record.modes?.[mode]) : [];
}

export type TutorialCompletionStore = ReturnType<typeof createTutorialCompletionStore>;
export const defaultTutorialCompletionStore = createTutorialCompletionStore();
export const readTutorialCompletions = defaultTutorialCompletionStore.read;
export const markTutorialCompleted = defaultTutorialCompletionStore.mark;
export const subscribeTutorialCompletions = defaultTutorialCompletionStore.subscribe;
