# WordPress tutorial tooling catalog

TourKit supplies the compiler, recorder, editor and player. Keep each plugin's lesson recipe, sample data, saved capture and build manifest in the plugin's repository so they can be updated alongside the screens they teach. The [workshop guide](README.md) documents the shared toolchain and the sample workshop.

## Compile and capture

| Entry point or function | Responsibility |
| --- | --- |
| [`npm run compile:wordpress`](../../package.json) and [`compile-wordpress.mjs`](../../tooling/compile-wordpress.mjs) | Read the recipe and plugin ZIP, check the step structure, and write the complete lesson into a new output directory. The recipe identifies the installed plugin entry file, expected plugin header version, admin start path and initial site options. |
| [`resolveWordPressVersion()`](../../tooling/wordpress-version.mjs) | Accept an exact stable release or resolve `latest` from the WordPress.org stable version offer before booting the site. |
| [`startWordPress()`](../../tooling/compile-wordpress.mjs) | Launch a disposable WordPress Playground. Prepare the core archive, install and activate the plugin, apply demo options and verify the WordPress, PHP and active plugin versions reported by the running site. |
| [`captureLesson()`](../../tooling/compile-wordpress.mjs) | Log into the disposable site's admin, visit the recipe's start screen and follow its ordered `click` and `visible` selectors. Capture the state before each click. A `contains` filter can wait for the expected text on a result screen. Bundle eligible local media and fonts for offline replay. |
| [`checkpoint()`](checkpoint.ts) | Record a full rrweb document checkpoint and return the target node ID, document path and referenced resources. Mask input values, exclude private elements and hidden inputs, and preserve visible submit and button captions. |
| [`privatizeEvent()` and `resourceKey()`](../../apps/recorder-extension/privacy.ts) | Apply capture privacy rules to DOM events and normalize asset keys. Captured visible UI text still needs a review before sharing. |
| [`exportBrowserCaptureZip()` and `importBrowserCapture()`](../../browser-capture/archive.ts) | Write and open editable `.tourkit` packages. [`parseBrowserCapture()`](../../browser-capture/validation.ts) validates the package structure and limits at the import boundary. |

The compiler outputs `recipe.json`, `lesson.tourkit`, `build.json`, standalone `index.html` and `studio/index.html`. Use `build.json` to trace the observed versions and the core and plugin ZIP hashes. Keep a separate saved capture and manifest for each WordPress version you want to teach.

## Build, edit and replay

| Entry point or function | Responsibility |
| --- | --- |
| [`buildWordPressLesson()`](../../tooling/build-wordpress-lesson.mjs) | Generate the standalone lesson and preload its project into Capture Studio. Both can be opened from the extracted files. |
| [`buildWordPressWorkshop()`](../../tooling/build-wordpress-workshop.mjs) | Assemble the static workshop from saved captures, recipes and build manifests. The workshop can be built without running WordPress. |
| [`loadRecipe()` and the recipe form](workshop/workshop.js) | Populate the browser form from a preset or custom workflow and download the authored JSON. The local compiler consumes the downloaded recipe and plugin ZIP. |
| [`CaptureStudio`](studio.tsx) and the [capture editing functions](../../browser-capture-studio/model.ts) | Open a saved lesson, edit instructions and targets, and reorder or remove steps. Save an updated `.tourkit` package or export the player as HTML. |
| [`browserCaptureInteractiveHtml()`](../../browser-capture-export/interactive.ts) | Embed a validated lesson and its player runtime into a portable HTML file. [`createBrowserCaptureReplay()`](../../browser-capture/replay.ts) replays the captured checkpoints and resolves their targets in the isolated frame. |
| [`runQuery()`](workshop/query.ts) and [`createTutorialServiceSimulator()`](../../simulation/index.ts) | Exercise synthetic campus-event and research-member collections in the browser. The demo handles `search`, `page` and `per_page` and returns WordPress-style result totals. Use a running WordPress installation to exercise a plugin's PHP, REST permissions or database queries. |
| [`npm run export:video`](../../tooling/export-capture-video.mjs) | Render each included lesson step as a slide and encode an MP4 using FFmpeg. Supports silent slides, synthesized narration and one numbered WAV per included step. |

## Review a plugin workflow

| Review area | What to record and verify |
| --- | --- |
| Plugin entry points | Link each lesson to the admin menu or screen handler and the PHP, JavaScript or REST callback that does the work. Include the capability or role a learner needs and any prerequisite setting. |
| Demo data | Seed the settings and records needed to reach the start screen. Research Team's mode switch, for example, needs a site in single-team mode. Use a disposable installation with synthetic data. |
| Interactions and success | Give each step a unique selector and finish with text or a UI state that proves the operation completed. Recheck across the WordPress and plugin versions you capture. |
| Workflows beyond clicks | For typing and richer actions, use the [Chrome recorder](../../CHROME_RECORDER.md). Set up relevant fixtures in WordPress for workflows that depend on another plugin, an external service or a particular PHP extension. |
| Playback and accessibility | Practice and reset the lesson offline, use Watch, inspect the target highlights and readable instructions, and reopen the package in Studio. Check menu icons and other bundled assets in the offline player. |
| Regression coverage | The [workshop browser test](../../tooling/wordpress-workshop.test.mjs) checks the local query demo and the recorded menu icon fonts offline. A new or changed recipe also needs its own live capture run and final-state verification. |
