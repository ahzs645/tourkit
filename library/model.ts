import type { TutorialLesson } from "../core/lesson";
import type { TutorialLevel, TutorialManifest, TutorialMode, TutorialSetup } from "../core/schema";

/**
 * A lesson as the library lists it, without its step bodies. A host with a
 * large catalog can ship these as browsing metadata and load a lesson's
 * manifest only when it is opened or exported.
 */
export type TutorialLessonSummary = Omit<TutorialManifest, "chapters"> & {
  chapterCount: number;
  stepCount: number;
};

/** An application lesson: a full manifest or its summary. */
export type TutorialLibraryLesson = TutorialManifest | TutorialLessonSummary;

/** Catalog details a capture package does not record, supplied by the host that lists it. */
export interface CapturedLessonDetails {
  description?: string;
  setup?: TutorialSetup;
  level?: TutorialLevel;
  estimatedMinutes?: number;
  prerequisites?: readonly string[];
}

/**
 * A captured website as the library lists it. It has no launch path, chapters
 * or manifest: the host opens the capture package with this ID in
 * `BrowserCapturePlayer`. Plain data, so it can be built ahead of time and
 * the recording loaded only when the lesson is opened.
 */
export interface CapturedLessonSummary extends CapturedLessonDetails {
  kind: "capture";
  /** The capture package's ID, which its progress and completion are stored under. */
  id: string;
  title: string;
  revision: string;
  stepCount: number;
}

/** Anything a library section can list. */
export type TutorialLibraryEntry = TutorialLibraryLesson | CapturedLessonSummary;

/** List a capture package: `capturedLessonSummary(browserCaptureLesson(capture), { description, level })`. */
export function capturedLessonSummary({ kind, id, title, description, revision, steps }: TutorialLesson<"capture">, details: CapturedLessonDetails = {}): CapturedLessonSummary {
  return { kind, id, title, ...(description ? { description } : {}), ...details, revision, stepCount: steps.length };
}

export function isCapturedLesson(entry: TutorialLibraryEntry): entry is CapturedLessonSummary {
  return "kind" in entry && entry.kind === "capture";
}

export function tutorialLessonSummary(manifest: TutorialManifest): TutorialLessonSummary {
  const { chapters, ...metadata } = manifest;
  return { ...metadata, chapterCount: chapters.length, stepCount: chapters.reduce((count, chapter) => count + chapter.steps.length, 0) };
}

/** Ordered, application-owned collections; section IDs need not be manifest tracks. */
export interface TutorialLibrarySection<T extends TutorialLibraryEntry = TutorialManifest> {
  id: string;
  title: string;
  description?: string;
  tutorials: readonly T[];
}

export interface TutorialLibraryStatus {
  completedAt?: number;
  /** Modes the lesson has been finished in, when the completion source records them. */
  completedModes?: readonly TutorialMode[];
  /** 1-based step reached by an interrupted run. */
  inProgressStep?: number;
}

export type TutorialLibraryStatuses = Readonly<Record<string, TutorialLibraryStatus>>;
export type TutorialLibraryStatusFilter = "all" | "todo" | "in-progress" | "done";

export const EMPTY_TUTORIAL_LIBRARY_STATUSES: TutorialLibraryStatuses = Object.freeze({});
export const TUTORIAL_LIBRARY_STATUS_FILTERS: ReadonlyArray<{ id: TutorialLibraryStatusFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "todo", label: "Not started" },
  { id: "in-progress", label: "In progress" },
  { id: "done", label: "Completed" },
];

export function tutorialStatusKind(status: TutorialLibraryStatus | undefined): Exclude<TutorialLibraryStatusFilter, "all"> {
  if (status?.completedAt !== undefined) return "done";
  if (status?.inProgressStep && status.inProgressStep > 0) return "in-progress";
  return "todo";
}

export function tutorialStepCount(tutorial: TutorialLibraryEntry): number {
  return "stepCount" in tutorial ? tutorial.stepCount : tutorial.chapters.reduce((count, chapter) => count + chapter.steps.length, 0);
}

export function tutorialChapterCount(tutorial: TutorialLibraryLesson): number {
  return "chapterCount" in tutorial ? tutorial.chapterCount : tutorial.chapters.length;
}

/** The application page a lesson runs on; a captured lesson has none. */
export function tutorialLaunchPath(tutorial: TutorialLibraryEntry): string | undefined {
  return isCapturedLesson(tutorial) ? undefined : tutorial.launch.path;
}

export function tutorialRoles(tutorial: TutorialLibraryEntry) {
  return tutorial.setup?.guidance?.roles.map(entry => entry.role) ?? tutorial.setup?.audience ?? [];
}

export function tutorialMatchesQuery(tutorial: TutorialLibraryEntry, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = [tutorial.title, tutorial.description, tutorial.id, tutorialLaunchPath(tutorial), isCapturedLesson(tutorial) ? undefined : tutorial.track, tutorial.setup?.goal, ...tutorialRoles(tutorial),
    tutorial.setup?.guidance?.answer, ...(tutorial.setup?.guidance?.route ?? []),
    ...(tutorial.setup?.audience ?? []), ...(tutorial.setup?.sources.flatMap((source) => source.articleIds) ?? [])]
    .filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/** A repeated lesson can appear in several collections, but counts once in overall progress. */
export function tutorialsInSections<T extends TutorialLibraryEntry>(sections: readonly TutorialLibrarySection<T>[]): T[] {
  return Array.from(new Map(sections.flatMap((section) => section.tutorials).map((tutorial) => [tutorial.id, tutorial])).values());
}

export function tutorialLibrarySummary<T extends TutorialLibraryEntry>(tutorials: readonly T[], statuses: TutorialLibraryStatuses) {
  const unique = Array.from(new Map(tutorials.map((tutorial) => [tutorial.id, tutorial])).values());
  const completedCount = unique.filter((tutorial) => tutorialStatusKind(statuses[tutorial.id]) === "done").length;
  // A retained progress record must not suggest a lesson that is already complete.
  const inProgress = unique.find((tutorial) => tutorialStatusKind(statuses[tutorial.id]) === "in-progress");
  const suggested = inProgress ?? unique.find((tutorial) => tutorialStatusKind(statuses[tutorial.id]) === "todo") ?? null;
  return { total: unique.length, completedCount, inProgress, suggested };
}

export function filterTutorialLibrarySections<T extends TutorialLibraryEntry>(
  sections: readonly TutorialLibrarySection<T>[],
  statuses: TutorialLibraryStatuses,
  { status = "all", query = "", lessonKind = "all", role = "", system = "", sectionId = "" }: {
    role?: string;
    system?: string;
    sectionId?: string;
    status?: TutorialLibraryStatusFilter;
    query?: string;
    /** A setup kind, or `capture` for every captured lesson. */
    lessonKind?: string;
  } = {},
) {
  return sections.map((section) => ({
    ...section,
    shown: section.tutorials.filter((tutorial) =>
      (status === "all" || tutorialStatusKind(statuses[tutorial.id]) === status)
      && (lessonKind === "all" || tutorial.setup?.kind === lessonKind || (lessonKind === "capture" && isCapturedLesson(tutorial)))
      && (!role || tutorialRoles(tutorial).includes(role))
      && (!system || tutorialLaunchPath(tutorial) === system)
      && (!sectionId || section.id === sectionId)
      && tutorialMatchesQuery(tutorial, query)),
  })).filter((section) => section.shown.length > 0);
}

/**
 * The same ordered sections can be handed to TutorialBulkExport by the consumer.
 * Export needs full manifests, so captured lessons are left out, along with any
 * section that lists nothing else; Capture Studio exports those.
 */
export function tutorialLibraryExportGroups(sections: readonly TutorialLibrarySection<TutorialManifest | CapturedLessonSummary>[]) {
  return sections.flatMap(({ id, title, tutorials }) => {
    const manifests = tutorials.filter((tutorial): tutorial is TutorialManifest => !isCapturedLesson(tutorial));
    return manifests.length || !tutorials.length ? [{ id, title, tutorials: manifests }] : [];
  });
}
