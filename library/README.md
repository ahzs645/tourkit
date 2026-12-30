# Published tutorial library

`TutorialLibrary` renders ordered lesson collections as cards or compact rows,
with search, setup/type and status filters, prerequisites, section navigation,
duration/level labels, progress badges, and Practice/Watch controls.
`TutorialLibraryProgress` supplies the overall progress and suggested next lesson.

The caller owns the catalog, section IDs/order, introductory copy, routing,
storage scope, optional menus and export environment. Sections can represent any
course categories; they do not need to match manifest v1's track enum.

```tsx
import { TutorialLibrary, TutorialLibraryProgress } from "tourkit/library";

const sections = [
  { id: "purchasing", title: "Purchasing", tutorials: purchasingLessons },
  { id: "stock-control", title: "Stock control", tutorials: inventoryLessons },
];

<TutorialLibrary
  sections={sections}
  statuses={statuses}
  onLaunch={(tutorial, mode) => startTraining(tutorial, mode)}
  layout="rows"
/>
```

## Large catalogs: list summaries, load lessons on open

Sections may hold lesson summaries instead of manifests.
`tutorialLessonSummary(manifest)` drops the step bodies and keeps the metadata
the library shows (title, description, setup, level, duration, launch fields)
with `chapterCount` and `stepCount`. A host can generate summaries at build
time, fetch only the collection being browsed, and load a lesson's manifest
when it is opened. The library passes the same objects to `launchHref`,
`onLaunch`, `renderMenu` and `renderBadge`. `TutorialCardMenu` accepts a summary
and loads the manifest through the Studio environment's `loadTutorial` only for
export and the AI prompt. `tutorialLibraryExportGroups` still needs manifests.

Use `launchHref(tutorial, mode)` instead of `onLaunch` for ordinary links.
The mode is `practice` or `autoplay`. Keep routes in the consumer; the library
does not assume a hash, router, stage registry or Studio environment.
`renderMenu(tutorial, onNotice)` can supply the existing `TutorialCardMenu`
inside the consumer's environment, or a menu owned by a different application.
`tutorialLibraryExportGroups(sections)` preserves the same grouping for
`TutorialBulkExport`. This keeps export capability optional.

## Captured websites

A section can list recorded websites with application lessons. Build an entry
with `capturedLessonSummary(browserCaptureLesson(capture), details)`, where
`details` holds what a recording does not: `description`, `setup`, `level`,
`estimatedMinutes` and `prerequisites`. The result is plain data with
`kind: "capture"`, the capture's `id`, `title`, `revision` and `stepCount`; a host
can generate it at build time and fetch the package when the lesson opens.

Type the section as
`TutorialLibrarySection<TutorialManifest | CapturedLessonSummary>` (or with
`TutorialLessonSummary`). Callbacks then receive that union, and
`isCapturedLesson(lesson)` tells the two apart. A captured lesson has no launch
path, chapters, track or manifest, so:

- `launchHref`/`onLaunch` must send it to a page that mounts
  `BrowserCapturePlayer` with that package and mode;
- `renderMenu` must return its own menu or nothing: `TutorialCardMenu` accepts
  application lessons only, which TypeScript enforces;
- `tutorialLibraryExportGroups` leaves captures out, and omits a section that
  lists nothing else. Capture Studio exports them;
- choosing an application page in the systems filter hides captures. The
  lesson-type filter gains **Captured website** when the catalog has any.

Search, roles, status, counts, prerequisites and suggestions treat both the
same. Status is keyed by ID, so a capture must not share an ID with a manifest.
Sections that list only manifests or summaries keep their types and behavior.

## Live status

`statuses` is a read-only record keyed by tutorial ID, with optional
`completedAt`, `completedModes` (each mode finished, Practice first) and
1-based `inProgressStep`. To adapt persistent stores, use
`createTutorialLibraryStatusSource({ readCompletions, readProgress, subscribe })`
and `useTutorialLibraryStatuses(tutorialIds, source)`.

The source's cache is scoped to its instance and the actual ordered IDs, so a
new catalog of the same length does not reuse another catalog's status. The
underlying `subscribe` should report both same-document writes and cross-tab
changes. A host without an observable store can call `source.invalidate()`
after a write. Create a separate source when the app/user/tenant scope changes.
The server snapshot is empty; client storage is read after hydration.

Completion takes priority over a retained interrupted run. Suggested lessons
prefer unfinished progress, then the first unstarted lesson in collection
order. A repeated lesson counts once in the overall progress summary.

A host adapter supplies its own stores, launch URLs, menus, lesson catalogs,
tabs and fixture links. This directory has no application imports.

`library.test.tsx` covers unrelated warehouse and observatory collections,
same-length catalog changes, persistence-source changes, live writes, export
grouping, filtering, prerequisites, menus, launch callbacks/links and captured
lessons in mixed sections.
