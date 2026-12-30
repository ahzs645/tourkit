# Tourkit

Guided tours for React applications. A lesson names your application's own
actions and the state they should produce; Tourkit plays it as hands-on
Practice or as a Watch demonstration, records new lessons from real use in an
authoring Studio, presents published lessons in a library, captures screenshots
and exports guides. An optional review layer adds pinned comments and drawings
to any interface. Tourkit imports no application routes, catalogs, fixtures or
state stores; the host supplies them through adapters.

Tourkit was extracted from, and is used by, the Webforms form builder.

The **Chrome recorder and Capture Studio** also support websites without a
Tourkit integration. Record rendered DOM, CSS, supported assets, actions and
native screenshots, edit the captured interface and tutorial steps, then export
an offline interactive walkthrough. [Build and use the recorder](CHROME_RECORDER.md).
[Reconstruct a practice lesson](RECONSTRUCTION.md) with local suggestions, optional model review, visual fallbacks and comparisons against a trusted demo.

**Live examples:** <https://ahzs645.github.io/tourkit/> — application integrations,
a simulated service and Capture Studio. The Pages site reflects the deployed
branch; build locally to try changes that have not been deployed.

## Features

- **Chrome recorder**: Manifest V3 extension, real DOM checkpoints and element
  targets, asset collection, masked native screenshots and durable local sessions.
- **Capture Studio**: import `.tourkit`/ZIP/JSON recordings, edit instructions,
  reorder steps, repair targets, replace captured text, review screenshots and
  export a self-contained interactive HTML file.
- **Written and branching lessons**: turn a pasted procedure into steps, ask
  scored questions with feedback, build paths on a map, and see learners' results
  on it.
  [How to write one](CHROME_RECORDER.md#write-a-lesson-or-add-questions).
- **Lesson checks**: find the steps whose control changed or went missing on the
  live site. [Check a lesson](CHROME_RECORDER.md#check-a-lesson-against-its-site).
- **Simulated services**: explicit request fixtures and stateful local CRUD
  collections for a demo frontend, with deterministic reset and no network fallback.
- **Practice and Watch playback** of one lesson. Practice grades the outcome in
  the host's state, so any valid route counts; Watch runs the same domain
  operations through an executor.
- **Semantic recording** of real user operations into editable steps, with
  suggested outcome checks from a host-supplied provider.
- **Studio**: a draft library and editor around a live, same-origin stage
  iframe, with seek, previews, screenshot review and draft import/export.
- **Lesson library**: sections, search, type/status filters, cards or rows,
  progress and a next-lesson suggestion.
- **Screenshot capture** in the browser (DOM-based) or through a Chromium CLI,
  with step fingerprints for freshness.
- **Exports** from one document model: PDF, DOCX, PPTX, HTML, Markdown,
  animated GIF and SCORM 1.2, plus editable draft and player JSON.
- **Share links** with a host-defined allowlist of launch paths and hash keys.
- **Optional review addon**: pinned comments, notes, drawings, pictures,
  replies, rounds, an author inbox and portable feedback files.
- **Static lesson validation** against declared host actions and fixtures,
  with JSON or Markdown reports.

## Install

Tourkit is not on the npm registry yet. It needs Node 22 or later and React 19
(`react` and `react-dom` `^19.3.0` are peer dependencies).

### From GitHub with npm

```sh
npm install github:ahzs645/tourkit
```

The package's `prepare` script runs the build, so installing from Git produces
`dist/` (ESM, TypeScript declarations, combined CSS and an import-graph
manifest). Import the subpaths:

```tsx
import { TutorialPlayer, NEUTRAL_TUTORIAL_DOM_POLICY } from "tourkit/player";
import { TutorialLibrary } from "tourkit/library";
import "tourkit/styles.css";
```

Runtime dependencies stay external to the ESM build; your bundler resolves
them from the installed package's dependencies. All files under `dist` travel
together, including shared chunks.

### From GitHub with pnpm

pnpm 10 runs a git-hosted package's build only when it is allowed, so list
Tourkit in `pnpm-workspace.yaml` and pin a commit on `main`:

```yaml
onlyBuiltDependencies:
  - tourkit
```

```sh
pnpm add github:ahzs645/tourkit#<commit sha>
```

### As a Git submodule, compiled from source

```sh
git submodule add https://github.com/ahzs645/tourkit.git modules/tourkit
```

Import the source entrypoints (`modules/tourkit/player`, `.../library`, and so
on) and let the host's bundler compile them. This is how Webforms consumes
Tourkit. In this arrangement:

- The host declares every dependency listed in Tourkit's `package.json`
  `dependencies` in its own `package.json`, and provides React itself.
- **Do not run `npm install` inside the submodule.** A second `node_modules`
  there gives the bundler a second copy of React, and hooks fail.
- The bundler must compile TypeScript/TSX and support CSS imports, including the
  checkbox's CSS module and Driver's CSS. See [Styles](#styles-and-examples).

[ADOPTING.md](ADOPTING.md) covers assets, fonts, the share codec, native
capture of another host and validation evidence for a new integration.

## Public entrypoints

The package exposes the JavaScript subpaths below plus `styles.css`. Source
consumers import the same names: subpath `x` is the directory `x/` or the file
`x.ts` at the root of the checkout. Anything deeper is internal and can move.

| Subpath | Main responsibility and APIs |
| --- | --- |
| `core` | React-free manifest/schema validation, the shared `TutorialLesson` view, `createTutorialActionBus`, action registry, aliases, checks, view comparison and semantic replay |
| `player` | `TutorialPlayer`, anchor helpers, iframe controller, `TutorialDomPolicy`, scoped progress/completion stores and surface registry |
| `recording` | Semantic/visual recorders, draft conversion/serialization/storage, content blocks and check-suggestion interfaces |
| `export` | `exportTutorial`, format metadata, export options/preferences/presets, the `tutorialDocument` model, `interactiveTutorialHtml` and `TutorialExportRuntime` |
| `studio` | `TutorialWorkspace`, `TutorialStudio`, `MyTutorials`, `TutorialStudioEnvironmentProvider`, `TutorialCardMenu` and `TutorialBulkExport` |
| `components` | Lesson-library page pieces without the Studio editor: `TutorialHubNav`, `TutorialCardMenu`, `TutorialBulkExport`, `TutorialSetupDetails` and the environment they read |
| `ui` | Shared buttons, inputs, dialogs, tooltips, search and selection controls |
| `library` | `TutorialLibrary`, lesson cards/rows, progress summaries, status-source adapters and section models |
| `tips` | `Tip`, `useTip` and the one-tip-at-a-time queue for one-time coachmarks, with per-user dismissal storage |
| `review` | Optional review model, storage, inbox, file exchange, layers and tutorial/Studio bindings |
| `share` | `createTutorialShareCodec` and its launch-route/hash-key policy |
| `session` | URL/session hooks, `TutorialSessionIntegration`, draft loading and the authoring bridge |
| `capture` | `TutorialCaptureRun`, capture protocol, framing, replay, screenshot capture and freshness helpers |
| `validation` | `validateTutorialLesson`, host metadata schema, lesson fingerprint and JSON/Markdown report model |
| `browser-capture` | Versioned capture package, bounded JSON/ZIP import, sanitization, isolated DOM replay and `browserCaptureLesson` |
| `browser-capture-studio` | `CaptureStudio`, `BrowserCapturePlayer`, editable real-element previews and reading exports |
| `browser-capture-export` | Self-contained interactive HTML export with a prebuilt trusted player runtime |
| `simulation` | `createTutorialServiceSimulator`: exact response fixtures, stateful collections and reset |

There is no root barrel that loads every feature. `core` cannot import React or
higher layers; core, player, recording and Studio do not import the optional
review addon. Boundary checks inspect source imports, CSS dependencies and build
inputs. The directories are subpaths of one package, not independently
versioned packages.

For semantic lessons, the application supplies content, ordering, routes, snapshots, semantic
actions, fixtures and reset behavior, launch policy and any offline host
runtime. Keep those adapters in the application, outside Tourkit.

## One-time tips

`tips` is for small coachmarks that point at a feature once, outside any
lesson: "Jump anywhere with ⌘K" beside a search button, or "Pin pages here"
beside a sidebar. It needs no manifest, player or driver.js, and imports only
React.

```tsx
import { Tip, resetTips } from "tourkit/tips";

<Tip
  tipKey="command-palette"
  anchor="[data-command-palette-trigger]"
  placement="bottom"
  title="Jump anywhere with ⌘K"
  storageKey={`acme.tips:${userId}`}
>
  Press ⌘K to search pages, records and actions.
</Tip>;
```

- Only one tip is on screen. Tips queue in mount order; after one is
  dismissed the next waits for a later page load instead of chaining.
- Dismissals are stored in localStorage under `storageKey`; scope it per user.
  `resetTips(storageKey)` brings them back (for a "Reset tips" setting).
- An anchored tip waits up to five seconds for its anchor, renders in a portal
  beside it, follows it on scroll and resize, and hides while it is off
  screen. It does not show while `hideAnchoredWhen` matches (phones by
  default); without `anchor` the tip renders inline.
- It is non-modal: focus is never moved or trapped. Esc (unless a modal dialog
  or menu is open) or the dismiss button closes it, and focus inside the tip
  returns to the anchor.
- Automated browsers (`navigator.webdriver`) get no tips unless localStorage
  `tourkit.tips.force` is `"1"`. Pass `suppressed` to decide yourself.

`tips/tips.css` (in the combined stylesheet, and imported by the component for
source consumers) styles the default `tourkit-tip` class prefix through
`--tourkit-tip-*` custom properties. Their colours default to the shared
`--tourkit-*` variables where the page sets them, and to the same values
otherwise. A host with its own design system passes
`classPrefix` (the block for `__head`, `__title`, `__close`, `__body`,
`__actions`, `__image`, `__tail` and the `--<prefix>-tail` property),
`closeIcon` and the button class names instead.

## WordPress plugin tutorials

Run `npm run build:wordpress` to open the bundled plugin examples, local REST query demo, recipe builder and video export instructions. Build a static, interactive lesson from an exact WordPress release, a plugin ZIP and an authored workflow. The compiler runs WordPress during capture and emits a learner HTML file and an editable Capture Studio project. [Build a WordPress tutorial](examples/wordpress/README.md).

## Chrome recorder and captured websites

```sh
npm ci
npm run package:extension
npm run build:capture-studio
```

Load `dist-extension/` through **chrome://extensions → Developer mode → Load
unpacked**. On the source website, choose **Start on this tab**, perform the
workflow, then **Stop recording → Open in Studio**. The extension bundles Studio;
no account or server is required. Its dashboard can download a `.tourkit` package.

The existing application Studio includes **Import captured website**. The
standalone editor in `dist-capture-studio/` accepts the same file. Both let you
change step instructions and order, select a different target in the captured
DOM, change captured text and replace screenshots. **Practice behavior**
adds named inputs, validation, branches, recovery, text bindings and control
coverage. Open `dist-capture-studio/studio.html` for the single-file editor. **Save package** preserves
editable data. **Interactive HTML** includes the player, captured states and
bundled assets in one file.

Captured playback uses real elements and saved interface states. It does not run
the source website's application JavaScript, reconnect its backend, or invent
unvisited workflows. For a frontend you control, `tourkit/simulation` supplies
explicit stateful service behavior; the `simulated-backend` example demonstrates
create, save, reopen, edit and reset. See [CHROME_RECORDER.md](CHROME_RECORDER.md)
for the format, privacy controls, exports, API examples and supported boundaries.

## Player integration

A lesson describes actions and outcomes. The host executes those actions and
supplies a fresh immutable snapshot whenever relevant state changes. Controls
carry stable `data-tutorial-id` attributes; optional `data-tutorial-aliases`
provide compatible alternate identifiers. Manifest anchors are objects such as
`{ id: "projects.save" }`, not strings.

```tsx
<TutorialPlayer
  manifest={lesson}
  state={{ projects, draft }}
  mode="practice"
  domPolicy={NEUTRAL_TUTORIAL_DOM_POLICY}
  onExecuteAction={executeProjectAction}
  subscribeToActions={subscribeToProjectActions}
  progressStore={projectProgress}
  onComplete={() => projectCompletions.mark(lesson.id, "practice", { revision: tutorialLessonRevision(lesson) })}
/>
```

The host defines `executeProjectAction`, a stable subscription callback that
calls `projectActionBus.subscribe(listener)`, and the scoped stores. Use the
same domain operation for a real control and for Watch playback. Recording
observes user operations; replay should not emit a second user gesture. Outcome
paths and action IDs use the host's own vocabulary. Tourkit does not implement
a host's business actions.

`resolveContextActions(context)` restores an expected view;
`resolveReturnAction(step)` can reopen a missing control's surface;
`isDurableCheckClause(clause)` chooses outcomes to keep observing. These
policies are host inputs. Without a context resolver the player infers no
navigation; without a durability policy only clauses with `watch: true` are
durable.

`TutorialDomPolicy` supplies `applicationDialogSelector`, an optional
`floatingWindowSelector` and `stepExpectsDialog(step)`. Start with
`NEUTRAL_TUTORIAL_DOM_POLICY` and override the dialog-opening predicate for your
own outcomes. The neutral policy is also what you get when `domPolicy` is
omitted. Supply the same policy to playback, capture and the Studio environment
(see [RUNTIME_SUPPORT.md](RUNTIME_SUPPORT.md#dom-and-dialog-policy)).

### Product tours

Moving an existing driver.js tour? [MIGRATING_FROM_DRIVER_JS.md](MIGRATING_FROM_DRIVER_JS.md)
maps its options one by one. A tour that explains an interface, rather than teaching a task, is a lesson of
`completion: "continue"` steps. Steps advance on Next, nothing is graded, and
`interaction: "guided"` keeps stray clicks from opening other surfaces
mid-tour. The player options below give such a tour the look and wording of
the host's own interface:

```tsx
const tour = parseTutorialManifest({
  schemaVersion: 1, id: "welcome", title: "Welcome", launch: { fixture: "app" },
  interaction: "guided", card: { size: "compact", pointer: false },
  chapters: [{ id: "tour", title: "Tour", steps: [
    { id: "files", completion: "continue",
      anchor: { id: "files.list", placement: "right", align: "start" },
      prepare: [{ id: "sidebar.open" }],
      overlay: { title: "Your files", body: "Everything you saved is here." } },
  ] }],
});

<TutorialPlayer
  manifest={tour}
  mode="practice"
  domPolicy={NEUTRAL_TUTORIAL_DOM_POLICY}
  onExecuteAction={runTourAction}
  persistProgress={false}
  keyboardNavigation
  labels={{ practice: "", progress: "{current} of {total}", next: "Next", finish: "Done", skip: "Skip tour" }}
  appearance={{ overlayOpacity: 0.7, stagePadding: 8, stageRadius: 8, cardGap: 12, ring: false, showSkip: true, closeIcon: "close" }}
  onStepChange={(step, index) => track("tour_step", { step: step.id, index })}
  onComplete={markTourDone}
  onStop={markTourSkipped}
/>
```

- `step.prepare` lists host actions run through `onExecuteAction` before the
  step's anchor is located, in every mode and on every entry (Back included):
  opening a drawer, switching a tab or a mobile pane. They must be repeatable
  navigation; they are not the learner's action and are never graded. An
  executor may return a promise to wait for an animation to settle.
- `anchor.align` (`start`, `center`, `end`) lines the attached card up with
  one edge of the control along the side `placement` chose.
- `card.size: "compact"` is a narrower card with smaller type for short copy.
- `labels` replaces every word on the player's own surfaces; `{current}`,
  `{total}` and `{criterion}` are filled in. `DEFAULT_TUTORIAL_PLAYER_LABELS`
  lists the keys.
- `appearance` sets the backdrop colour and opacity (an explicit opacity
  dims Practice too), the cutout's padding and radius, the card's gap, whether
  the accent ring is drawn, a text Skip button that stops the run, and a
  close cross in place of the stop square.
- `keyboardNavigation` lets ArrowRight and ArrowLeft press Next and Back
  while the card offers them, except in editable fields and open application
  dialogs. Escape always stops.
- `onComplete` fires on Finish and `onStop` on the stop icon, Skip or Escape,
  so a host can tell a finished tour from a skipped one.

To make the card look exactly like the host's own popovers, pass
`renderCard`. Tourkit still positions it, lights the control, moves focus and
handles the keyboard; the host draws the contents from the step's title, body,
formatted progress, labels and `next`/`previous`/`stop` handlers. Render the
supplied `notice` somewhere in the card: it carries Tourkit's paused, "Bring
it into view" and hint content, so those moments stay recoverable. The card
element carries `data-card-position` (the side of the control it sits on) and
`--tourkit-arrow-offset` (where along that edge the control is), enough to
draw a popover arrow in CSS:

```tsx
renderCard={(card) => (
  <div className="my-popover">
    <button className="my-popover-close" aria-label={card.labels.stop} onClick={card.stop}>×</button>
    <h2>{card.title}</h2>
    <p>{card.body}</p>
    {card.notice}
    <footer>
      <button onClick={card.stop}>{card.labels.skip}</button>
      <span>{card.progress}</span>
      <button disabled={!card.canGoPrevious} onClick={card.previous}>{card.labels.previous}</button>
      <button disabled={!card.canGoNext} onClick={card.next}>
        {card.isFinish ? card.labels.finish : card.labels.next}
      </button>
    </footer>
  </div>
)}
```

```css
[data-card-position="bottom"] .my-popover::before {
  content: ""; position: absolute; top: -10px;
  left: calc(var(--tourkit-arrow-offset) - 5px);
  border: 5px solid transparent; border-bottom-color: var(--card);
}
```

### Colours

One set of CSS variables colours every Tourkit screen: the players, tips, lesson
library, Tutorial Studio, review, Capture Studio, and their dialogs and menus.
Set them once on `:root`. Tourkit's defaults have zero specificity, so your rule
wins in any stylesheet order:

```css
:root {
  --tourkit-bg: var(--card);
  --tourkit-ink: var(--card-foreground);
  --tourkit-ink-2: var(--muted-foreground);
  --tourkit-accent: var(--primary);
  --tourkit-accent-ink: var(--primary-foreground);
  --tourkit-ring: var(--primary);
  --tourkit-font: inherit;
}
```

| Variable | Colours |
| --- | --- |
| `--tourkit-bg`, `--tourkit-bg-2` | Cards, fields and dialogs; the page behind them |
| `--tourkit-ink`, `-ink-2`, `-ink-3` | Text, from strongest to quietest |
| `--tourkit-line`, `-line-soft`, `-track` | Field borders; card borders; progress and slider tracks |
| `--tourkit-accent`, `-accent-ink` | Links, selection and buttons, and the text on them |
| `--tourkit-accent-hover`, `-accent-soft` | Made from the accent unless set |
| `--tourkit-primary`, `-primary-hover`, `-primary-ink` | Filled buttons only, when they should differ from the accent. Set all three |
| `--tourkit-success`, `-warning`, `-danger`, each with `-soft` | Status text and buttons, and the panel behind it |
| `--tourkit-question` | Questions on the path map; its `-soft` shade is made from it unless set |
| `--tourkit-ring` | The highlight around the control a step is about |

If your own colours change with a `.dark` class, variables that point at them,
as above, need nothing more. Fixed colours need a second value. When `.dark` is
on `<html>`, `:root` also applies in dark mode, so set the dark values on
`:root.dark`; when it is on another element, set them on `.dark`. A value set on
a wrapper colours what is inside it, but dialogs and menus open at the end of
`<body>` and take theirs from `:root`.

Three things keep their own colours: a recorded page, the chapters of a video
timeline, and review pins, whose colour the reviewer picks. The recorder
extension has no host and uses the defaults.

## Published lesson library

The learner library takes plain ordered sections and status records. Section
IDs are independent of the manifest's `track`, which is also yours to name.

```tsx
const sections = [
  { id: "purchasing", title: "Purchasing", tutorials: purchasingLessons },
  { id: "stock-control", title: "Stock control", tutorials: stockLessons },
];

<TutorialLibrary
  sections={sections}
  statuses={statuses}
  onLaunch={(tutorial, mode) => startTraining(tutorial, mode)}
  layout="rows"
/>;
```

Use `launchHref(tutorial, mode)` for links or `onLaunch` for controlled
playback. Modes are `practice` and `autoplay`. The component includes search,
lesson-type and status filters, cards/rows, setup and prerequisite details,
section navigation, duration/level labels and progress badges.
`TutorialLibraryProgress` adds total completion and a next/continue suggestion.
Sections can list lesson summaries (`tutorialLessonSummary`) rather than
manifests, so a large catalog is browsed from lightweight metadata and each
lesson loads on open. `renderMenu` provides optional host menus, and `tutorialLibraryExportGroups`
preserves section grouping for export. The supplied `TutorialCardMenu`,
`TutorialBulkExport` and `TutorialExportGroup` type are exported from `components`
(and from `studio`);
wrap that UI in the host's `TutorialStudioEnvironmentProvider`. Plain library
browsing does not require a Studio environment or export dependency.

A section can also list captured websites, beside or instead of application
lessons:

```tsx
import { browserCaptureLesson } from "tourkit/browser-capture";
import { capturedLessonSummary, isCapturedLesson } from "tourkit/library";

const supplierSite = capturedLessonSummary(browserCaptureLesson(capture), {
  description: "Order from the supplier's website.", estimatedMinutes: 4,
});
const sections = [{ id: "purchasing", title: "Purchasing", tutorials: [...purchasingLessons, supplierSite] }];

// onLaunch={(lesson, mode) => isCapturedLesson(lesson) ? openCapture(lesson.id, mode) : startTraining(lesson, mode)}
<BrowserCapturePlayer
  capture={capture}
  mode={mode}
  progressStore={progress}
  onComplete={(finished) => completions.mark(capture.id, finished, { revision: supplierSite.revision })}
/>;
```

The summary is plain data, so the library loads neither the recording nor the
replay engine. Progress and completion use the same stores as `TutorialPlayer`,
under the capture's ID; keep it distinct from your manifest IDs. Without a
`progressStore` the player stores nothing. A run whose later steps use an answer
typed earlier reopens at the question, because answers are never stored
([details](browser-capture/README.md#progress-and-completion)).

`createTutorialLibraryStatusSource({ readCompletions, readProgress, subscribe })`
and `useTutorialLibraryStatuses(tutorialIds, source)` adapt persistent state.
The cache belongs to the source instance and the actual ordered IDs, so
same-length catalogs cannot share stale results. Subscribe to local writes as
well as matching browser storage events, or call `source.invalidate()` after
non-observable writes. Completion takes precedence over interrupted progress;
unfinished progress is suggested before a new lesson. See
[library/README.md](library/README.md) and the
[two-collection example](examples/library.tsx).

## Studio, recording and capture

`TutorialWorkspace` composes the personal draft library and editor without a
router. The host controls `openDraftId` (`null` for the library, an ID for the
editor, `undefined` while loading), `onOpenDraft`, headers and toolbar slots.
`TutorialStudioEnvironmentProvider` supplies one environment per React tree.
Start from `DEFAULT_TUTORIAL_STUDIO_ENVIRONMENT`; its catalog and stage list are
empty and review is absent.

The environment defines catalog loading, stage/fixture choices, draft creation
and storage, routes, view restoration, anchor inference, suggested checks,
sharing, export/capture runtimes, optional review and navigation links. A
`TutorialCheckSuggestionProvider` projects the host's semantic operations into
suggested checks; Tourkit does not infer another application's state model by
itself.

The stage supplies `TutorialSessionIntegration`, an observed action bus, a
reset that resolves after state and DOM commit, draft loading, and a choice of
authoring, learner or capture mode. Studio and its stage share an origin and
compatible draft storage. Changing the iframe controller's `targetOrigin` alone
does not make cross-origin authoring work.

The [Studio example](examples/studio/README.md) implements a complete
project-creation workflow: modal/dropdown recording, edit/save/reload, seek,
Practice/Watch, screenshot review/capture, document export, draft import/export
and shared playback in a fresh browser context. Its launch paths work below a
nested deployment path.

The [Astra practice example](examples/astra/README.md) uses the same project
model to teach when a customer agreement changes the priority. Try the offline
sample, record a new example and export a self-contained practice lesson.
Run `npm run astra` for the local authoring server.

The `capture` entrypoint supports DOM-based capture in Studio. The separate
native CLI uses Chromium pixels and the same stage replay handshake:

```sh
npm run capture -- --manifest lesson.tutorial.json \
  --base-url http://localhost:3000 \
  --launch-url http://localhost:3000/training/stage.html \
  --database my-tutorial-drafts --out output/lesson
```

The running stage must implement the capture protocol and read the specified
draft database/store. `--draft` accepts an editable draft instead of a
manifest; `--store`, `--region-selector`, `--margin`, `--viewport` and
`--channel` configure storage, framing and browser selection. The runner writes
PNGs, a capture report, an editable draft, HTML, Word and PDF. Native captures
are marked unreviewed; inspect the images before distributing them.
`--tutorial <id>` requires an application wrapper that supplies catalog lookup.
See [ADOPTING.md](ADOPTING.md#native-capture-of-another-host) for the
programmatic runner.

## Exports, assets and sharing

Document Kit writes HTML, Word, tagged PDF, Markdown and PowerPoint guides for Tutorial Studio and the export API. [Capture Studio reading guides](examples/wordpress/README.md#export-reading-guides-with-document-kit) use the same writers for recorded browser lessons.

`exportTutorial(source, format, onProgress?, options?, runtime?)` accepts a
draft or manifest. Reading formats share one document model: PDF, DOCX, PPTX,
HTML, Markdown, animated GIF and SCORM 1.2. Draft and player JSON preserve
their own editing and delivery contracts. SCORM is an offline reading course.
Interactive HTML requires an explicit `TutorialExportRuntime.interactive`
provider containing the host application, fixtures and actions.
SCORM uses Document Kit for its written steps and images. Tourkit packages the course and records LMS progress.

In Studio, open **Decision table, help and related tutorials** on a step. Enter the choice, its effect and what to check. Add questions, recovery instructions and links as needed. The player and HTML reading guides use expandable answers. Printed guides, Markdown and slides show the answers in full. Root-relative links open on the serving site. Use absolute HTTPS URLs when sharing outside that site.

Use **Focus highlights** to select multiple controls or areas. **Number all fields with arrows** assigns numbers within the screenshot. Edit each number, label and direction individually. Capture before a click that closes a window. If an expected numbered field is missing, capture reports which field needs attention. Automatic screenshot numbers follow the action sequence and are omitted on pictures with authored field numbers.

Static guides use saved screenshots; if screenshots are requested but absent,
mark the affected steps text-only, capture them, or disable screenshots. A live
stage is required only when images need replay/capture. Default PDF output
embeds Roboto through Document Kit. Optional Liberation Sans requires all four URLs
in `runtime.pdfFonts.LiberationSans` (`normal`, `bold`, `italics`,
`bolditalics`); the host serves those files and their licence under its actual
base path. Missing configuration or failed font loads produce an error instead
of an invisible fallback.

`createTutorialShareCodec(policy)` accepts the host's allowed launch paths and
hash keys. Tourkit contains a pinned browser distribution of json-url under
[vendor/json-url](vendor/json-url/README.md), with provenance and notices;
installation does not rebuild it. `t1` tokens, checksums and codecs are stable.
Shared lesson links omit screenshots and recorded narration; same-site
narration asset references can remain. The recipient needs the compatible
instrumented application and referenced assets. Use draft export for an
editable copy with its saved media.

## Optional review addon

The `review` subpath provides pinned comments, notes, drawings, pictures,
replies, rounds, resolve/reopen, fingerprints, snapshots, an author inbox and
file exchange. A `ReviewSurface` supplies the subject's ID/kind, parts,
anchors, current view and point-to-part mapping. `createReviewEnvironment`
supplies labels, storage and the inbox through `ReviewEnvironmentProvider`.

Use `ReviewFeedbackLayer` for an arbitrary interface, `TutorialReviewLayer`
with a scoped `createTutorialReviewStepStore` for a lesson, or
`StudioReviewHost` through `TutorialStudioEnvironment.review`. The addon is
optional; its subject kinds accept the application's own vocabulary. See
[review/README.md](review/README.md) and the
[proposal-editor example](examples/review.tsx).

## Scoped storage

Create stable service instances for each app/user scope:

| Factory | Default storage and integration |
| --- | --- |
| `createTutorialProgressStore({ namespace, storage?, legacyRevision? })` | Session storage; pass as `progressStore` to `TutorialPlayer` or `BrowserCapturePlayer` |
| `createTutorialCompletionStore({ namespace, storage? })` | Local storage; call `.mark(id, mode, { revision })` from the host's completion handler |
| `createTutorialContentTemplateStore({ namespace, storage? })` | Local storage; Studio `contentTemplates` |
| `createTutorialStepSetStore({ namespace, storage? })` | Local storage; `stepSets` on Studio and `CaptureStudio` |
| `createTutorialExportPreferences({ namespace, storage? })` | Local storage; Studio `exportPreferences` |
| `createTutorialExportPresetProfile(schema?, { namespace, storage? })` | Local storage; Studio `exportPresets` |
| `createDefaultTutorialDraftStore({ databaseName?, storeName? })` | IndexedDB in a browser, otherwise memory; share the selected store with Studio, stage and capture |
| `createReviewEnvironment({ namespace, ... })` | Separate reviewer/inbox stores; see the review contract |

Tutorial storage factories accept a lazy `() => Storage | null`. Without a
namespace, keys are `tourkit:<name>`; with one they are
`<namespace>:tutorial:<name>`. The full key list is in
[RUNTIME_SUPPORT.md](RUNTIME_SUPPORT.md#storage-and-wire-identifiers).
Progress and completion stores expose `.subscribe`, covering same-document
writes and relevant browser storage events. Session progress is tab-scoped;
completion can be shared across tabs through local storage.

An interrupted run is saved as a stable step ID plus the lesson revision
(`tutorialLessonRevision`: the manifest's optional `revision`, otherwise a
hash of the ordered step IDs), never as a bare step number. Resuming finds
that step by ID in the current lesson, even after steps were inserted,
removed or reordered; a removed step resumes at the nearest earlier step that
remains, or the run starts over. Completion is recorded per mode, so a Watch
finish never replaces a Practice one. Step-number records from earlier
versions resume only when `legacyRevision(tutorialId)` proves the revision
they counted; completions are migrated as they are read. Action buses,
surface registries and tutorial-review step stores also have instance
factories. They do not remove the one-active-player-per-document limit.
Namespaces separate records; they provide no authentication or security
boundary.

## Styles and examples

Import the built `styles.css` once for the complete theme, utilities, preflight
and component CSS. A source consumer that already owns Tailwind v4 preflight can
instead import `ui/theme.css` after Tailwind, add the Tourkit source to
Tailwind's `@source` list and support CSS-module imports for shared controls.
Source player imports include Driver's CSS. Theme it with the variables under
[Colours](#colours). An app that compiles the source can also use them as Tailwind classes, such
as `bg-tk-bg` and `text-tk-ink`. The theme uses a `.dark` ancestor
for dark mode. Capture Studio follows the same class; a recording keeps the
colours it was captured with. The standalone Studio and the extension set the
class from the system's colour scheme.

| Example | Build command | Output |
| --- | --- | --- |
| Small task list | `node tooling/build-example.mjs task-list` | `.tmp-tourkit-example` |
| Modal/dropdown workflow | `node tooling/build-example.mjs dialog-workflow` | `.tmp-tourkit-dialog-example` |
| Full Studio and stage | `node tooling/build-example.mjs studio` | `.tmp-tourkit-studio-example` |
| Warehouse/observatory libraries | `node tooling/build-example.mjs library` | `.tmp-tourkit-library-example` |
| Proposal review and inbox | `node tooling/build-example.mjs review` | `.tmp-tourkit-review-example` |
| Stateful local service | `node tooling/build-example.mjs simulated-backend` | `.tmp-tourkit-simulated-backend-example` |
| Captured website editor | `npm run build:capture-studio` | `dist-capture-studio` |

`npm run build:examples` builds the six application examples. Serve an output directory over HTTP
to try it. `npm run build:site` builds every example into `site/<id>/` with a
landing page; that is what the Pages site deploys. Every example build checks
its actual input graph for application imports. Examples contain demonstration
data only.

## Static lesson validation

The validator accepts a manifest or draft and explicit host metadata:

```sh
npm run validate:lesson -- --input lesson.tutorial.json --host host.json \
  --format markdown --output output/lesson-validation.md
```

Required host fields are `actionIds` and `fixtureIds`. Optional fields are
`repeatedAnchorIds`, `initialSnapshot`, exact pre-step `stepSnapshots`,
`aliases` and `evidence: { checkedAt, fingerprint }`. The report distinguishes
schema and undeclared-action/fixture errors from warnings about repeated anchors
without context, already-satisfied checks, stale screenshots or
stale/unverifiable evidence. It reuses Tourkit's schema, outcome and freshness
implementations.

Exit codes are 0 when there are no errors, 1 for validation errors (also
warnings with `--fail-on-warnings`), and 2 for CLI, configuration or read
failures. Evidence age limits are opt-in through `--max-evidence-age-days`; a
fingerprint detects lesson changes, not authenticity. Static validation executes
no actions and proves no live DOM behavior, learner competency or document
appearance.

## Development

```sh
npm ci
npm run check          # source/CSS boundaries, pinned codec, TypeScript
npm test               # boundary and codec tooling tests, then Vitest
npm run build          # dist/: ESM, declarations, styles.css, build manifest
npm run build:examples # the six application examples
npm run build:capture-studio # standalone captured-website editor
npm run package:extension   # unpacked Chrome extension and ZIP
npm run package:advanced    # separate local demo recorder with debugger access
npm run build:site     # examples plus landing page under site/
npx playwright install chromium
npm run test:browser   # Studio, dialog, library, review and native-capture acceptance
npm run test:capture:browser # DOM isolation, edits, written lessons and offline export
npm run test:translations # one spreadsheet for many lessons
npm run test:check-capture # lesson checks against a changed site
npm run test:extension:browser # real MV3 recording against a local fixture
npm run capture -- --help
npm run validate:lesson -- --help
npm run check:capture -- --help
npm run translations -- --help
```

`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can select an existing Chromium binary
instead. The browser tests serve their own local HTTP fixtures and need the
example builds. They are executable assertions about the examples, not a
substitute for checking your own host application. CI runs check, test,
example builds, the recorder and browser tests on Node 22. Extension tests require
full Chromium with extension support; `TOURKIT_TEST_EXTENSION_CHROMIUM` can select
that executable separately. To automate Chrome's native screenshot API, the test
uses a broader permission in a disposable manifest/profile and visits a local
fixture. It asserts that the distributed manifest retains `activeTab` and has no
required host grants. Toolbar permission activation still needs a manual check.

## Documentation

- [CHROME_RECORDER.md](CHROME_RECORDER.md): record, import, edit and publish captured
  websites; simulated services and their limits.
- [ADOPTING.md](ADOPTING.md): integrating Tourkit into a new host.
- [RUNTIME_SUPPORT.md](RUNTIME_SUPPORT.md): supported runtime boundaries,
  storage and wire identifiers, current limitations.
- [DESIGN.md](DESIGN.md): design decisions.
- [MIGRATING_FROM_DRIVER_JS.md](MIGRATING_FROM_DRIVER_JS.md): moving a
  driver.js tour onto Tourkit, with RenderCV as the worked example.
- [CHANGELOG.md](CHANGELOG.md): what changed since 0.1.0.
- [VERIFICATION.md](VERIFICATION.md): recorded verification and its limits.
- [library/README.md](library/README.md), [review/README.md](review/README.md),
  [examples/studio/README.md](examples/studio/README.md).
- [`guidance/integrate-tourkit`](guidance/integrate-tourkit/SKILL.md): an
  agent skill for action/state mapping, dialog cooperation, Studio/stage
  integration and browser acceptance. Copy it into your agent's skills
  directory (for example `.agents/skills/integrate-tourkit`). For a new host,
  begin with one real workflow, its fixture reset and the neutral DOM policy,
  then add the library, authoring, capture, sharing or review capabilities that
  host requires.

## Licence

MIT © Ahmad Jalil. See [LICENSE](LICENSE). The bundled json-url distribution
carries its own licence and notices under [vendor/json-url](vendor/json-url).
