# Changelog

## Unreleased

### Written, branching and scored lessons

- Capture Studio can start a lesson from text. **Write a lesson** turns a pasted
  procedure into steps, and **Add step** puts text steps and questions into a
  recording. Tutorial Studio has **Add steps from text** under More.
- **Path map** shows where every step leads. Drag from a step to connect it, and
  see any step that cannot be reached or cannot finish. It edits the same
  outcomes and links as before, so existing lessons open in it unchanged. Paths
  that meet again are drawn as one, and only real loops say "Back to". Arrow keys
  move along the map, and long lessons have an overview and can be fitted to the
  window. Colours tell questions, feedback, recorded steps and text apart, lines
  back to an earlier step are always drawn, and the map counts its steps,
  questions and finishes. The map uses React Flow and dagre, which load when it is first opened.
  **An app that compiles Tourkit from source and shows Capture Studio needs
  `@xyflow/react` and `@dagrejs/dagre`**; the versions are in `package.json`.
- Steps can be added on the path map: **+** on a line, or drag from a step to an
  empty spot. Dragging from a question can also give it a new answer.
- Preview starts at any step from the map, can play that part again, and warns
  when a later step needs something typed earlier.
- **Learner results** shows on the map which answers people choose. Learners can
  save a results file when the author offers it, or a host passes
  `BrowserCapturePlayer`'s `onRun` records to Capture Studio's `results`. They hold
  no names and nothing typed. The optional `resultsFile` field of a lesson is
  refused by earlier Tourkit versions.
- A question has two to eight answers, each with its own destination. Feedback
  for a wrong answer stays off the main path: Watch and reading guides skip it.
- **Score the first try** works on questions and on recorded steps. Practice
  gives no highlight, **Show me** replaces Next, and the result appears at the
  end. `BrowserCapturePlayer` passes `{ correct, total }` as the second argument of
  `onComplete`.
- Steps can be saved as a named set with `{{blanks}}` and added to other lessons.
  `stepSets` on `CaptureStudio` or the Studio environment chooses where they are
  kept; the default is `createTutorialStepSetStore()`.
- `npm run check:capture` opens the site a lesson was recorded on and lists the
  steps whose control changed or went missing.
- Workshop drafts (`.workshop.json`) can be imported.
- A step can be duplicated. Deleting a step sends what led to it to the step
  after it, instead of leaving a broken route.
- The capture format stays at version 1. Steps gain optional `scene` and `scored`
  fields; Tourkit versions before this one refuse files that use them.

### Interactive video

- Capture Studio makes a lesson from an MP4 or WebM that stops for questions and
  notes, with captions and a transcript to find the moments.
- Any step can start with a clip, and wrong answers can replay the part that
  explains them. The offline player plays clips without a connection.
- The capture format stays at version 1 with optional `media` and step `clip`;
  earlier Tourkit versions refuse files that use them.
- Fixed: a written question whose wrong answers have no feedback could not be
  added.

### Translations

- **Translations** in Capture Studio holds a lesson in several languages, with
  CSV export and import. Text is keyed by its original, so a repeated sentence is
  translated once, and editing the original asks for its translation again.
- Interactive HTML opens in the learner's language and offers the others.
  `BrowserCapturePlayer` takes `language`. Right-to-left languages are supported.
- `translateTutorial`, `tutorialTexts` and `reviewTranslation` in `core` do the
  same for live lessons, and `npm run translations` keeps one spreadsheet for a
  whole catalogue.
- `TutorialPlayerLabels` gains `readingTime` and `readingTimePaused`.
- The capture format stays at version 1 with optional `language` and
  `translations`; earlier Tourkit versions refuse files that use them.

### One theme for every screen

- The `--tourkit-*` variables now colour the lesson library, Tutorial Studio,
  review and every dialog and menu, as well as the players and Capture Studio.
  Set them once on `:root`. Before, those screens followed only the Tailwind
  `--color-brand-*` colours, and their backgrounds could not be changed.
- Setting `--tourkit-accent` is enough for a brand colour: the hover and soft
  shades are made from it. `--tourkit-primary`, with `-hover` and `-ink`, gives
  filled buttons a colour of their own.
- The defaults sit on the page's root instead of on Tourkit's elements. Rules on
  `.tourkit-surface`, `.tourkit-overlay` and `.tk-capture` keep working for those
  elements. `ui/theme.css` now includes `ui/tokens.css`.
- **Changed:** `--color-brand-*`, `--color-danger-*` and `--color-success-*` no
  longer colour Tourkit's screens or the shared `ui/` controls. They remain in
  `ui/theme.css` for a host's own classes. A host that restyled Tourkit through
  them sets `--tourkit-accent` instead.
- **Changed:** in dark mode, filled buttons are light with dark text, like the
  step card's, which makes them easier to read. For the earlier look, set
  `--tourkit-primary: #2563eb`, `--tourkit-primary-hover: #1d4ed8` and
  `--tourkit-primary-ink: #fff` on `.dark`.

- **Changed:** shared `ui/` controls have one colour class where they had a light
  and a `dark:` one. An app that passes only a light colour, such as
  `className="text-slate-700"` on `Input`, now gets it in dark mode too. Use a
  `tk-*` class or add the `dark:` one.

### One vocabulary, one colour table

- Every surface calls the playback modes **Practice** and **Watch**
  (`TUTORIAL_MODE_LABELS` in `core`). "Try it", "Wait for user" and "Autoplay"
  are gone from the interface. Manifest values (`practice`, `autoplay`) are
  unchanged. Tests that find buttons by "Try it" or "Try again" need
  "Practice" and "Practice again".
- `shared/tokens.ts` defines the `--tourkit-*` colours for every surface, with
  `ui/tokens.css` as the same table in CSS. The player's `--tourkit-accent` is
  now blue instead of dark yellow, which was too faint as text on white;
  `--tourkit-ring` stays yellow. Hosts that set these variables are unaffected.
- The name is written "Tourkit" everywhere.
- `driver.js` 1.12.1, `docx` 9.16.2, and `html2canvas-pro` 2.6.9, which no
  longer asks for Node 24.

### Public entry points for hosts that compile the source

- Every public subpath now has one source entry of the same name, so a host that
  compiles the checkout imports `modules/tourkit/<subpath>` and nothing deeper.
  `session`, `capture` and `validation` gained root files for this. **Breaking:**
  `recording/capture.ts` moved to `capture.ts` and `tooling/validate-lesson.ts`
  to `validation.ts`; package imports and the command-line validator are unchanged.
- Added the `components` subpath: `TutorialHubNav`, `useTutorialHubView`,
  `TutorialCardMenu`, `TutorialBulkExport`, `TutorialSetupDetails` and the
  environment they read, for a lesson-library page that does not load Studio.
- Newly public: `Drawer` (`ui`); `topmostApplicationDialog` (`player`);
  `labelNear` (`review`); the canvas helpers `frameTutorialCanvas`,
  `normalizeTutorialCaptureGradients`, `restoreCapturePopovers` and `guidePointer`
  (`capture`); `tutorialDocument`, `stepParagraphs`, `interactiveTutorialHtml`,
  `TutorialBrandingSchema`, `tutorialStorageKey`, `defaultDocumentFonts` and
  `layoutDocumentPdf` (`export`).
- The interactive export no longer loads the Document Kit guide writers (about
  440 KB) with the export dialog.

### Tracks, DOM policy and review pictures no longer assume the first host

- A manifest or draft `track` can be any identifier (`TutorialTrack` is a
  string); it still defaults to `getting-started`, so every existing file stays
  valid. **Breaking:** the default Studio environment offers only "Getting
  started". List your own in `TutorialStudioEnvironment.tracks`. A lesson whose
  track is not listed keeps it. Code that switched over the five old values
  needs a fallback.
- **Breaking:** `DEFAULT_TUTORIAL_DOM_POLICY` is now the neutral policy, and
  `LEGACY_TUTORIAL_DOM_POLICY` is gone. A host that relied on the old default
  defines it and passes it as `domPolicy` to `TutorialPlayer`,
  `TutorialCaptureRun`, native capture and its own `findTutorialAnchor`,
  `waitForTutorialAnchor` and `observeTutorialAnchor` calls:

  ```ts
  const HOST_DOM_POLICY: TutorialDomPolicy = {
    ...NEUTRAL_TUTORIAL_DOM_POLICY,
    floatingWindowSelector: ".pb-modal-layer > .pb-window",
    stepExpectsDialog: (step) => (step.check?.all ?? []).some((clause) =>
      clause.path === "surfaces" || clause.path.startsWith("surfaces.")),
  };
  ```

- `TutorialStudioEnvironment.domPolicy` gives the same policy to Studio's stage
  overlay, focus picker, step navigation and screenshots, and to pictures taken
  for an export. These could not be given one before.
- A review picture's confirmation is written as `noSensitiveData: true` instead
  of `noPatientData: true`. Files and stored reviews with the old field are read
  as before, and unconfirmed pictures are still refused. **Breaking:** code that
  builds or reads a `ReviewAttachment` uses the new name, and a Tourkit from
  before this change refuses new review files that contain pictures. Files
  without pictures still open there.

### Captured websites in the lesson library

- `TutorialLibrary`, `TutorialLibraryProgress` and the section model list captured
  websites beside application lessons. Build an entry with
  `capturedLessonSummary(browserCaptureLesson(capture), details)`, and tell the
  two apart in callbacks with `isCapturedLesson`. Sections of manifests or
  summaries keep their types and behavior. `TutorialCardMenu` does not accept
  captures and `tutorialLibraryExportGroups` leaves them out.
- `BrowserCapturePlayer` accepts `mode`, `progressStore`, `onStepChange` and
  `onComplete(mode)`. With a store it reopens an interrupted Practice run by step
  ID, or at the question when a later step needs an answer typed earlier; answers
  are never stored. Without one it stores nothing, as before.
- `core` exports `TutorialLesson`, a read-only view of either format, with
  `tutorialManifestLesson`; `browser-capture` exports `browserCaptureLesson`. The
  revision and progress functions accept it as well as a manifest. Neither file
  format changed.

### One step card and one highlight in both players

- Lessons on the live application and lessons on a captured website show the
  same step card (`player/step-card.tsx`) and the same yellow ring
  (`shared/highlight-ring.ts`). The screenshot marker and the live guide
  (`guideCapturedLesson`) use that ring too, and it stops pulsing for people
  who ask for reduced motion.
- `BrowserCapturePlayer` and `ScreenshotWalkthroughPlayer` accept `labels`, the
  same set the application player takes. The set gained `completeTitle` and
  `practiceAgain`; code that builds a complete `TutorialPlayerLabels` object
  must add them.
- **Breaking:** the captured players' card has the application player's words
  and names. The heading is "Practice · 1 of 4" instead of "Step 1 of 4". The
  buttons are named "Previous tutorial step", "Next tutorial step", "Finish
  tutorial" and "Pause tutorial" for assistive technology and tests ("Watch
  demonstration" is unchanged), the retry button reads "Retry", and the last
  card says "Nice work — you did it!".
- **Breaking:** the `tk-capture-lesson-*` and `tk-capture-complete-icon`
  classes are gone. Theme the card with `--tourkit-*` on `.tk-capture`; find it
  with `.tourkit-step-card` and its position with
  `data-testid="tutorial-card-heading"`.
- A captured card is placed by the application player's placement code. It
  tries a narrower width before it moves under the page.
- The application player's card sets its own title weight and box sizing, so it
  no longer changes with the host's CSS reset. Its step buttons are 44 px tall
  on touch screens. Resume, recovery and completion buttons follow
  `--tourkit-accent` instead of a fixed blue.
- Tip colours default to the shared `--tourkit-*` variables. The
  `--tourkit-tip-*` overrides work as before.

### Capture Studio looks and works like Tutorial Studio

- Capture Studio uses the shared buttons, fields, dialogs and menus, and takes
  its colours from the `--tourkit-*` tokens, so it is blue instead of purple.
  It has a dark mode: under a host's `.dark` ancestor, and following the system
  setting in the standalone Studio, the Chrome extension's pages and the
  WordPress editor page. The captured page keeps its recorded colours.
- **Breaking:** the options under **More export options** are menu items, as in
  Tutorial Studio. Host tests that find "Interactive HTML" and the guides by
  role need `menuitem` instead of `button`.
- **Breaking:** hosts must load `tourkit/styles.css` (or scan the source with
  Tailwind) for Capture Studio's controls. The learner's player still needs only
  its own rules, and `player-runtime.json` did not grow. The CSS variables
  `--tk-ink`, `--tk-purple` and similar are gone; set `--tourkit-*`.
- On a phone the header and toolbars take one row each, so the captured page
  starts about a third higher.
- Added `Select` to `ui`: a native select styled like `BuilderSelect`.
- The lesson library, export, review and Studio panels use `brand-*` for their
  accent in place of `sky-*`.

### Menus and dialogs keep the keyboard's place

- `ContextMenu` returns focus to the button that opened it, on Escape and when an
  item is chosen, and pressing that button again closes the menu. The button
  needs `aria-haspopup="menu"` and `aria-expanded` for the second part.
- Primary buttons are a darker blue in dark mode, so their white text is
  readable. Finishing a captured lesson moves focus to the closing card.
- Undo in Capture Studio does nothing while a dialog is open.
- Back in a captured lesson that opened partway through goes only to a step that
  leads there, never into another branch.

### A step card makes room for the dialog its step opens

- Watch points before it acts: it rings a step's control for a moment, then
  uses it. A control that closes with its own click (Yes in a question) used to
  be gone before the step looked for it, so it was never highlighted. Once an
  action closes its control the ring lets go at once, or moves to the dialog the
  action opened, instead of staying where the control was for up to 2.5 seconds.
- When a dialog opens over the control a step marks (Watch presses it first and
  explains after), the card moves off the dialog, or as far off as the screen
  allows. The ring, region and arrow stop pointing at the covered control, and a
  dimmed step lights the dialog. A host's `floatingWindowSelector` windows count
  once they cover the control.
- `npm run export:video` works on captured lessons with edits, branches or a
  chosen entry step.

### Layers are ranked the way the browser paints them

- The player finds the dialog or window in front by comparing `z-index` within
  each stacking context. It compared the highest number anywhere above each
  layer, so a menu at 1000 on the page counted as behind a window at 10000
  inside an isolated stage, and the lesson paused as if the window covered it.

### Every public subpath has one source entry

- Added the `components` subpath: `TutorialHubNav`, `TutorialCardMenu`,
  `TutorialBulkExport`, `TutorialSetupDetails` and the environment they read,
  without the Studio editor. `ui` also exports the drawer, and `export` the
  `tutorialDocument` model and `interactiveTutorialHtml`.
- Hosts that compile Tourkit from source find subpath `x` at `x/` or `x.ts` in
  the checkout root. **Breaking for such hosts:** `recording/capture.ts` and
  `tooling/validate-lesson.ts` are now `capture.ts` and `validation.ts`.

### Library lesson summaries

- `TutorialLibrary`, `TutorialLibraryProgress`, the lesson card/row and the
  section model accept lesson summaries (`tutorialLessonSummary`: metadata,
  `chapterCount` and `stepCount`, no step bodies) as well as manifests, and pass
  the same type to the host's callbacks. A host can browse a large catalog from
  lightweight metadata and load a lesson's manifest only when it opens.
- `TutorialCardMenu` accepts a summary and loads the manifest through the
  environment's `loadTutorial` for export and the AI prompt.
  `TutorialStudioEnvironment.buildTutorialHref`, `tutorialLaunchHref` and
  `tutorialStudioHref` take only the fields they read.

### Progress survives lesson revisions; completion is kept per mode

- Interrupted runs are saved by stable step ID and lesson revision instead of a
  step number. `tutorialLessonRevision(manifest)` returns the manifest's new
  optional `revision`, or one derived from the ordered step IDs. On resume the
  saved step is found by ID wherever a later revision moved it; when it was
  removed, the run resumes at the nearest earlier step that remains, or starts
  over. A changed lesson can no longer put the learner on another step.
- **Breaking:** `progressStore.read(id, mode, lesson)` takes the lesson (a
  manifest) instead of a step count and returns a `TutorialResumePoint` with a
  `resolution`. `save` needs a step ID and revision; build the position with
  `tutorialProgressPosition(manifest, stepIndex)`. `peek` also reports `stepId`
  and `revision`.
- Records written by earlier versions hold only a step number. They resume only
  when the store's `legacyRevision(tutorialId)` option proves the lesson
  revision they counted; otherwise the run starts at the beginning. Completion
  is stored separately and is unaffected.
- Completion records keep a `modes` map (`practice`, `autoplay`), so finishing a
  lesson in Watch no longer replaces its Practice completion. The summary
  `completedAt`/`mode` prefer Practice. `mark(id, mode, { revision })` can
  record the revision finished. Existing single-mode records are read as that
  mode's completion. `tutorialCompletedModes(record)` lists the modes, and
  library statuses carry `completedModes`.

### One-time tips

- Added the `tips` subpath: `Tip`, `useTip`, `resetTips` and a shared queue so
  only one coachmark is on screen at a time. Dismissals persist per host-chosen
  storage key, anchored tips wait for and follow their anchor, and automated
  browsers get no tips by default. Hosts can keep their own styling through
  `classPrefix`, `closeIcon` and button class names. It needs only React and
  works with React 18. Extracted from Societyer.

### Host integration fixes

- Builds set the JSX mode themselves. esbuild ignores `tsconfig.json` under a
  `node_modules` directory, so a pnpm git install on CI emitted classic JSX with
  no `React` import, and the first render threw `React is not defined`. The
  build now refuses to finish with classic JSX in its output, and CI renders the
  built player from such a path (`npm run test:dist`).
- `driver.js/dist/driver.css` is no longer imported. Its blanket
  `.driver-active *` rule, and the rule that undid it, switched on host elements
  hidden with `pointer-events: none`, so a closed drawer's invisible backdrop
  took clicks meant for the highlighted control. The rules Tourkit needs are in
  the player's own injected CSS.
- `onError` reports each step that cannot be shown.
- `renderCard` now draws the recovery card too, through the new `error` prop, so
  a host card stays in the host's words. A failed step moves focus to its card,
  and Escape stops the run from it.
- A held arrow key moves one step, not one per repeat.
- The spotlight and scrolling respect `prefers-reduced-motion`.
- Document Kit writes the reading guides in every build, including native
  capture guides and review feedback PDFs. PDF export uses local fonts and
  keeps the existing options for covers, contents and pagination.

### Chrome recorder and captured-website Studio

- Added a Manifest V3 recorder for rendered DOM, element targets, CSS/assets and
  masked native screenshot checkpoints. Recording sessions survive popup closure
  and worker restart; pause/resume, navigation segments and capture notes are
  available in the local dashboard.
- Added the versioned `tourkit-browser-capture` package, bounded JSON/ZIP import,
  `.tourkit` exchange and an isolated replay controller. Captured site scripts
  and service connections do not run in this player.
- Added Capture Studio with step editing, reordering, target repair, captured
  text edits, screenshot review, local autosave and recovery. Existing
  `TutorialWorkspace` exposes **Import captured website**.
- Added standalone Practice/Watch playback, HTML/Markdown guides and a
  self-contained interactive HTML exporter. Inputs survive checkpoint changes
  until reset; the final recorded result is shown before completion.
- Added explicit service simulation with response fixtures, stateful CRUD,
  search, required-field validation and reset, plus a project-workspace example.
- Added four public subpaths, standalone Studio and extension builds, ZIP
  packaging and CI checks for actual DOM replay, editor exchange, offline export
  and real extension recording. Captures preserve their privacy classification;
  imported recordings are never declared synthetic automatically.

Product-tour support, added while moving RenderCV's driver.js onboarding tour
onto Tourkit. See [MIGRATING_FROM_DRIVER_JS.md](MIGRATING_FROM_DRIVER_JS.md)
and the README's [Product tours](README.md#product-tours) section.

### Manifest

- `step.prepare`: host actions run through `onExecuteAction` before a step's
  anchor is located, in every mode and on every entry (Back included). They
  run during catch-up as well, are kept through Studio drafts and are checked
  by the static validator against the host's declared actions.
- `anchor.align` (`start`, `center`, `end`) lines an attached card up with
  one edge of the control, offset by the stage padding as driver.js does. The
  Studio step editor offers it as "Card alignment".
- `card.size: "compact"`: a narrower card with smaller type for short copy.

### Player

- `labels`: every word on the player's own surfaces, with `{current}`,
  `{total}` and `{criterion}` placeholders. `DEFAULT_TUTORIAL_PLAYER_LABELS`
  and `formatTutorialLabel` are exported.
- `appearance`: backdrop colour and opacity (an explicit opacity also dims
  Practice), cutout padding and radius, attached-card gap, whether the accent
  ring is drawn, a text Skip button, and a close cross instead of the stop
  square.
- `keyboardNavigation`: ArrowRight and ArrowLeft press Next and Back while
  the card offers them, except in editable fields and open application
  dialogs.
- `renderCard`: the host draws the card's contents from the step, labels and
  navigation handlers, and places Tourkit's `notice` content. The card
  element carries `data-card-position` and `--tourkit-arrow-offset` for a
  popover arrow.
- The player re-checks whether the anchor is in view when a CSS transition
  or animation ends, so a control that slides in on a transform no longer
  leaves its step suspended.

### Build

- Tourkit builds from a path inside `node_modules`, where pnpm's store sits
  on GitHub's runners and where pnpm builds a git-hosted Tourkit. Four exported
  components (`Spinner`, `TutorialSetupDetails`, `TutorialLibraryProgress`,
  `StepViewContext`) now declare their return types; declaration emit failed
  on their inferred types there (TS2883). CI builds from such a path.

### Styles

- New CSS variables `--tourkit-accent`, `--tourkit-accent-ink`,
  `--tourkit-ring` and `--tourkit-font`. The ring and its glow are drawn
  from `--tourkit-ring`.
- The default `--tourkit-*` values now have zero specificity, so host rules
  on `.tourkit-surface` and `.tourkit-overlay` override them in any
  stylesheet order. The wrapper of the step overlay has the class
  `tourkit-overlay`.

## 0.1.0

First public release: Practice and Watch playback, semantic recording, the
authoring Studio, the lesson library, screenshot capture, document exports,
share links and the optional review layer.
