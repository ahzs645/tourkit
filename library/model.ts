import type { TutorialManifest, TutorialMode } from "../core/schema";

/**
 * A lesson as the library lists it, without its step bodies. A host with a
 * large catalog can ship these as browsing metadata and load a lesson's
 * manifest only when it is opened or exported.
 */
export type TutorialLessonSummary = Omit<TutorialManifest, "chapters"> & {
  chapterCount: number;
  stepCount: number;
};

/** The library lists full manifests or lesson summaries. */
export type TutorialLibraryLesson = TutorialManifest | TutorialLessonSummary;

export function tutorialLessonSummary(manifest: TutorialManifest): TutorialLessonSummary {
  const { chapters, ...metadata } = manifest;
  return { ...metadata, chapterCount: chapters.length, stepCount: chapters.reduce((count, chapter) => count + chapter.steps.length, 0) };
}

/** Ordered, application-owned collections; section IDs need not be manifest tracks. */
export interface TutorialLibrarySection<T extends TutorialLibraryLesson = TutorialManifest> {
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

export function tutorialStepCount(tutorial: TutorialLibraryLesson): number {
  return "stepCount" in tutorial ? tutorial.stepCount : tutorial.chapters.reduce((count, chapter) => count + chapter.steps.length, 0);
}

export function tutorialChapterCount(tutorial: TutorialLibraryLesson): number {
  return "chapterCount" in tutorial ? tutorial.chapterCount : tutorial.chapters.length;
}

export function tutorialRoles(tutorial: TutorialLibraryLesson) {
  return tutorial.setup?.guidance?.roles.map(entry => entry.role) ?? tutorial.setup?.audience ?? [];
}

export function tutorialMatchesQuery(tutorial: TutorialLibraryLesson, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = [tutorial.title, tutorial.description, tutorial.id, tutorial.launch.path, tutorial.track, tutorial.setup?.goal, ...tutorialRoles(tutorial),
    tutorial.setup?.guidance?.answer, ...(tutorial.setup?.guidance?.route ?? []),
    ...(tutorial.setup?.audience ?? []), ...(tutorial.setup?.sources.flatMap((source) => source.articleIds) ?? [])]
    .filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/** A repeated lesson can appear in several collections, but counts once in overall progress. */
export function tutorialsInSections<T extends TutorialLibraryLesson>(sections: readonly TutorialLibrarySection<T>[]): T[] {
  return Array.from(new Map(sections.flatMap((section) => section.tutorials).map((tutorial) => [tutorial.id, tutorial])).values());
}

export function tutorialLibrarySummary<T extends TutorialLibraryLesson>(tutorials: readonly T[], statuses: TutorialLibraryStatuses) {
  const unique = Array.from(new Map(tutorials.map((tutorial) => [tutorial.id, tutorial])).values());
  const completedCount = unique.filter((tutorial) => tutorialStatusKind(statuses[tutorial.id]) === "done").length;
  // A retained progress record must not suggest a lesson that is already complete.
  const inProgress = unique.find((tutorial) => tutorialStatusKind(statuses[tutorial.id]) === "in-progress");
  const suggested = inProgress ?? unique.find((tutorial) => tutorialStatusKind(statuses[tutorial.id]) === "todo") ?? null;
  return { total: unique.length, completedCount, inProgress, suggested };
}

export function filterTutorialLibrarySections<T extends TutorialLibraryLesson>(
  sections: readonly TutorialLibrarySection<T>[],
  statuses: TutorialLibraryStatuses,
  { status = "all", query = "", lessonKind = "all", role = "", system = "", sectionId = "" }: {
    role?: string;
    system?: string;
    sectionId?: string;
    status?: TutorialLibraryStatusFilter;
    query?: string;
    lessonKind?: string;
  } = {},
) {
  return sections.map((section) => ({
    ...section,
    shown: section.tutorials.filter((tutorial) =>
      (status === "all" || tutorialStatusKind(statuses[tutorial.id]) === status)
      && (lessonKind === "all" || tutorial.setup?.kind === lessonKind)
      && (!role || tutorialRoles(tutorial).includes(role))
      && (!system || tutorial.launch.path === system)
      && (!sectionId || section.id === sectionId)
      && tutorialMatchesQuery(tutorial, query)),
  })).filter((section) => section.shown.length > 0);
}

/** The same ordered sections can be handed to TutorialBulkExport by the consumer; export needs full manifests. */
export function tutorialLibraryExportGroups(sections: readonly TutorialLibrarySection[]) {
  return sections.map(({ id, title, tutorials }) => ({ id, title, tutorials }));
}
