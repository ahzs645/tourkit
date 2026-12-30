# Chrome recorder, captured websites and Studio

Tourkit can record a website's rendered interface, save its real elements and
visible states, and turn them into an editable tutorial. The recorder, editor and
learner player work locally. A backend service is not required for this workflow.

The captured website and an instrumented application lesson are separate
authoring formats. A capture preserves rrweb DOM snapshots/mutations, supported
CSS and assets, element targets, steps and screenshot checkpoints. An application
lesson invokes the host's semantic actions and checks its state. Importing a
capture does not manufacture semantic actions, declare real data synthetic, or
restore the source application's executable JavaScript.

## Try the complete workflow

Use Node 22 or later in a fresh clone:

```sh
npm ci
npm run package:extension
npm run build:capture-studio
node tooling/build-example.mjs simulated-backend
```

1. Open `chrome://extensions`, enable **Developer mode**, choose **Load
   unpacked**, and select `dist-extension/`. The ZIP in `.artifacts/` contains the
   same extension; extract it before loading the folder.
2. Open the source website and click the **Tourkit Recorder** toolbar button.
   Enter a title, choose whether to include screenshots, and optionally add
   private CSS selectors. Select **Start on this tab**.
3. Close the popup and perform the workflow. Clicks and form interactions create
   steps; the recorder saves DOM checkpoints around them. Source-site actions
   during recording still act on the source website, so use appropriate demo data.
4. Reopen the popup and choose **Stop recording**. The recorder flushes
   acknowledged chunks and waits for queued screenshots/resources within its
   bounded capture budget. Check any capture notes.
5. Choose **Open in Studio**. This opens the extension's bundled editor with your
   capture already loaded. **All recordings** opens the local session dashboard.
6. Edit and preview the tutorial, then use **Save package** to retain an editable
   `.tourkit` file. Use **More export options → Interactive HTML** for a standalone
   learner file that opens locally, or choose a reading guide.

To try a frontend that uses no real service, serve
`.tmp-tourkit-simulated-backend-example/` over HTTP. For example:

```sh
python3 -m http.server 4173 --directory .tmp-tourkit-simulated-backend-example
```

Open `http://localhost:4173`, record creating a project, save it, reopen it, edit
it and reset the demo. Its API client uses the stateful service adapter described
below. Recorded input values are masked by default; visible text derived from
those inputs still needs review.

## Import into the existing Studio

The existing `TutorialWorkspace` shows **Import captured website**. Selecting it
opens Capture Studio, which accepts a `.tourkit` ZIP, its equivalent `.zip`, or a
`tourkit-browser-capture` JSON file. **Back to application tutorials** returns to
the existing lesson workspace.

The standalone app in `dist-capture-studio/` accepts the same files. Serve that
directory over HTTP to import or try its built-in sample. A web editor cannot
read an extension's private IndexedDB directly; the downloaded package is the
portable handoff. The bundled extension editor reads its own recordings locally.

### What authors can change

| Control | Persisted result |
| --- | --- |
| Tutorial title, step title and instruction | Author-facing and learner-facing text |
| Move earlier/later, delete, include in tutorial | The authored sequence; recorded checkpoint times stay attached to each step |
| Action type | The expected captured-element interaction or explicit Continue |
| Change target | A selected real DOM node, its document identity and useful fallback metadata |
| Edit captured text | A leaf text/input edit applied to matching recorded nodes in that document segment |
| Replace screenshot, description, review | The publishable screenshot and its review state |
| Where this step goes, or Path map | The next step, a correction step, where each answer leads, or an explicit finish |
| Add step | A text step, a question, or steps from pasted text or a saved set |
| Video clip | Part of a video, played before the step |
| Translations | The lesson and the player in other languages |
| Score the first try | Practice without a highlight, counted in the learner’s result |
| Inputs and outcomes | A named field and a check on its answer |
| Show a learner’s answer | A text-only template on a selected label |
| Link another control | An alternate route from the current screen |
| Interaction coverage | A downloadable inventory of visible controls, package warnings and unreachable steps |
| Join or replace a recording | Append an alternate path or swap in one recorded screen |
| Simulated API data | Validated JSON fixtures or stateful demo collections |
| Redact a copy | A separate package with an exact phrase removed, assets and screenshots omitted |
| Practice / Watch, Back / Next, Reset | Preview of element-triggered progression, timed playback and deterministic restart |

The editor autosaves valid edits in browser IndexedDB. A **Resume saved edits**
banner offers recovery after reload; it does not silently overwrite newer edits
with the original recording. **Save package** remains the way to move between
browsers or preserve data before uninstalling the extension.

Text editing is an authoring tool, not a comprehensive anonymizer. A name may
also occur in another node, later state, image or screenshot. Interface and image
changes invalidate an earlier reviewed classification. Review all relevant
copies before sharing.

### Narrated MP4

Save the edited `.tourkit` package and run `npm run export:video -- lesson.tourkit tutorial.mp4 --auto-voice` from the Tourkit checkout. Use `--audio-dir narration` with numbered WAV clips for your own voice. Omit narration flags for a silent video. The CLI renders one checkpoint per included step. [Requirements and timing](examples/wordpress/README.md#export-a-video).

### Exports

| Export | Contains | Intended use |
| --- | --- | --- |
| `.tourkit` package | Validated `capture.json` and a README in a ZIP, including events, assets, steps and publishable screenshots | Reopen and edit in Studio |
| Interactive HTML | Trusted Tourkit player code, CSS, embedded capture data and assets | Open locally or serve as an interactive tutorial |
| HTML guide | Instructions and selected screenshots | Reading/printing |
| Markdown guide | Instructions and screenshot references/data | Documentation workflows |

Capture exports do not include editor-only original screenshot backup pixels.
Capture Studio also exports Word and PDF reading guides. Interactive HTML
omits the editor's API fixtures. A portable package retains the event history,
including deleted steps and replaced takes. Treat the entire package as sensitive.

## Analyze and reconstruct

Open **Analyze and reconstruct** to review the inventory, apply local suggestions,
supply a visual fallback or add practice rules. Optional AI review sends a
previewed inventory to a selected model with your consent. The separate
trusted-demo command compares selected results to a local reference.
See [Reconstructing a practice lesson](RECONSTRUCTION.md) for the setup, data
sent, supported controls and limits.

## Write a lesson or add questions

A lesson does not need a recording. Choose **Write a lesson** on the first
screen and paste a procedure, or use **Add step** to put written steps between
recorded ones. The preview shows the steps before anything is added.

```text
To add a teammate:

1. Open {{product}}
2. Which role fits a new member?
   They write pages.
   [ ] Administrator | Administrators can delete the site.
   [x] Editor
3. Invite the member
   Enter their address, then select Invite.
```

- Each numbered or bulleted item is a step. The lines under it are its text.
- `[x]` marks the right answer and `[ ]` a wrong one. Text after `|` becomes a
  feedback step that leads back to the question.
- `{{product}}` asks for a value each time the text is used.
- **Save these steps as** keeps the text as a set in this browser. Adding a set
  makes new steps, so changing one lesson never changes another.

**Path map** draws the routes between steps, and you can build a lesson on it:

- **+** on a line adds a step there: text, a question, or feedback on a wrong
  answer. Every other route goes on leading where it did.
- Drag from the circle under a step to another step to connect them, or to an
  empty spot to make a new step. From a question, choose which answer goes there,
  or **New answer**. **Where this step goes** does the same from the keyboard.
- The play button on a step starts **Preview** there. **Play again** repeats that
  part, and **Start at** changes to the beginning. If a later step needs something
  typed earlier, Preview says so.
- Scroll to move, pinch or hold Ctrl or Cmd and scroll to zoom, and use the
  overview in the corner to cross a long lesson.

Each step has a coloured tag: blue for recorded, purple for a question, amber for
feedback and grey for text. An amber dashed line leads back to an earlier step, a
green answer is the right one of a scored question, and red marks a step that
needs attention. Steps that no path reaches wait beside the map. The bar above it
names steps that cannot be reached, routes to hidden or deleted steps, and loops
with no way to finish.

**Learner results…** shows on the map how people did: how many runs came to each
step, how often the first try was right, and how many took each answer. Thicker
lines were taken more often.

1. Tick **Let learners save a results file when they finish**, and export the
   Interactive HTML again.
2. Learners select **Save my results** at the end and send you the file.
3. Choose **Add results files…** and select as many as you like. A file added
   twice counts once.

The file holds answers and steps, with no name and nothing typed. Results stay in
your browser and are never part of the lesson's package. Only people who finish
can save a file; an app that shows the lesson can also report
[who stops, and where](browser-capture/README.md#learners-results).

Questions count the learner’s first try and never highlight the answer. A
recorded step can do the same with **Score the first try**. The result shows
when Practice finishes. A host reads it from `onComplete`.
SCORM packages from Tutorial Studio still report completion only.

## Make a video interactive

**Start from a video**, or **Add step → From a video…**, turns an MP4 or WebM
into steps. Play or drag to a moment, then ask a question or show a note there.
The lesson plays the video to each stop, waits for the learner, and goes on.

- Answers, scoring, feedback and paths are the same as for written questions.
  Give a feedback step its own clip to replay the part that explains the answer.
- Any step can start with a clip, recorded ones included: the learner watches
  the part, then does it on the recorded page. Set **From** and **To** under
  **Video clip** in the step panel.
- **Add captions** reads `.vtt` or `.srt`. Clicking a line in the transcript goes
  to its end, where a question about it belongs. Captions are translated with the
  lesson; sound and picture are not.

A video can be up to 40 MB and is kept inside the lesson, which has a limit of
64 MiB. Clips play in the interactive player and its HTML. Reading guides show
the frame at each stop, and `npm run export:video` still makes plain MP4,
which cannot ask questions and leaves clips out.

## Translate a lesson

**Translations** puts every text of a lesson beside its translation: titles,
instructions, answers, feedback, image descriptions and the player's own
buttons. French, Spanish and German start with those buttons done.

- A text is translated once, wherever it appears. Editing the original asks for
  its translation again and offers the earlier one; until then learners see the
  original.
- **Export CSV** makes a spreadsheet for a translator, and **Import CSV** reads
  it back. Rows whose original has since changed are left out and counted.
- The recorded page stays in the language it was recorded in. To teach a French
  interface, record it in French.

The package holds all its languages. Interactive HTML opens in the learner's
browser language and has a language menu; `lesson.html#lang=fr` chooses one.
Reading guides and the screenshot walkthrough hold one language, chosen under
**Preview and export in**. PDF guides cover Latin, Greek and Cyrillic scripts;
for others, use the Word or HTML guide.

For many lessons, keep one spreadsheet per language. It accepts `.tourkit`
packages and Tourkit manifests, and running it again keeps what is translated:

```sh
npm run translations -- fr.csv lessons/
npm run translations -- fr.csv lessons/ --language fr --apply lessons-fr
```

A React host translates a manifest itself, from a dictionary it already loaded:

```tsx
import { translateTutorial } from "tourkit/core";

<TutorialPlayer manifest={translateTutorial(manifest, french)} labels={frenchLabels} />;
```

Step IDs do not change, so saved progress carries over between languages.

## Check a lesson against its site

A site changes after it is recorded. This opens it and looks for the control of
every step:

```sh
npm run check:capture -- lesson.tourkit --base-url https://staging.example.org --output report
```

| Result | Meaning |
| --- | --- |
| Found | The control is there under its recorded name |
| Changed | A control is there, but its name, selector or page differs |
| Missing | No visible control matches, or the page did not open |
| Not checked | The step has no control on this page yet, is hidden, or was written in Studio |

The first pass only opens pages, so steps inside a dialog are not checked.
`--act` does each recorded action to reach them. It changes data, so point it at
a test site. It fills fields with the value the lesson expects or an obvious
placeholder. Use `--storage-state` for a site with a sign-in, and `--pages` for
pages that need a query string, which recordings leave out. The command exits
with 1 when a step is missing, so it can run in CI. It never edits the lesson:
repair a step with **Change target** or **Join or replace a recording**.

## Author a practice path

1. Open `dist-capture-studio/studio.html` after `npm run build:capture-studio`.
   This file includes the editor and player and can work offline. Import a capture.
2. On an input or change step, open **Inputs and outcomes**, enter a variable
   name such as `title` and apply it. Selects use their visible option text.
3. On Save, check `title` with **Has a value**. Under **Where this step goes**,
   set **On success** to the result and **On error** to a correction step. Give the correction input the same
   variable name. A proposed required check only takes effect after acceptance.
4. Pick a text-only label on the result screen and enter `{{title}} / {{category}}`.
   Only named variables are substituted. Values are rendered as plain text.
5. To join a second path, record it at the same viewport size, append it and
   link a control or outcome to its entry step. Appending preserves the old
   finish. Replacing a screen preserves its title and outcomes. Re-select any
   alternate links or bindings that depended on the original nodes.
6. Inspect **Interaction coverage** on each important screen. It checks visible
   reconstructed controls and the authored graph. It cannot enumerate routes
   that never appeared. Practice both outcomes before sharing. **Previous**
   follows the actual path. **Retry** clears the current answer. **Watch** follows
   the included steps in sequence and skips feedback. Reset clears all practice values and history.

Exact redaction removes literal text in JSON string values, including repeated
rendered copies and fixture values. It discards bundled assets and screenshots.
Review variants, split text, attributes, paths and remaining data separately.
A redacted package can lose styles and images. Re-record with synthetic data
when a clean copy cannot be confirmed.

## How interaction works without the original backend

The player reconstructs actual DOM elements in a script-disabled iframe. Each
authored step points to a captured node and a checkpoint. Clicking the expected
button advances to the next authored state. Input fields accept new learner text,
which is kept as local session state across matching checkpoints. Input steps
complete on an explicit committed interaction, such as Enter, rather than the
first character. The last action can seek its recorded result before completion.
Reset removes learner input and returns to the initial state.

That is sufficient for a guided workflow such as opening a dialog, completing
fields, selecting Save and viewing a recorded success state. Arbitrary new
routes, unseen dropdown options, recalculated charts, server validation and
business rules must be authored or provided by an application integration.
Reordering checkpoints changes tutorial order; it does not infer new causal
states. Preview the sequence after editing.

Replay sanitizes executable elements, event handlers, navigation, forms,
resource references and dangerous CSS before reconstruction. It rewrites known
assets to embedded data and omits unsupported resources. Restrictive CSP and
nested script-disabled frames provide additional isolation. The original
application's JavaScript is never executed in captured playback.

## Stateful service simulation for a frontend you control

`tourkit/simulation` supplies an API-client adapter for a controlled demo
frontend. It supports exact request/response fixtures and explicitly declared
JSON collections. Unknown requests return a demo error and never fall through
to the real network.

```ts
import { createTutorialServiceSimulator } from "tourkit/simulation";

const demo = createTutorialServiceSimulator({
  origin: "https://demo.example",
  collections: [{
    name: "projects",
    path: "/api/projects",
    records: [],
    required: ["name"],
    searchFields: ["name"],
  }],
  fixtures: [{
    id: "current-user",
    request: { method: "GET", url: "/api/me" },
    response: { body: { id: "demo-user", name: "Alex" } },
  }],
});

// Give this function to your owned frontend's API client before startup.
const apiFetch = demo.fetch;
await apiFetch("/api/projects", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: "Autumn launch" }),
});
const projects = await (await apiFetch("/api/projects")).json();
// GET /api/projects/:id, PATCH/PUT, DELETE and ?q=... share this local state.
demo.reset(); // Restore seeded records, fixture counters and generated IDs.
```

Fixtures match method, normalized URL/query and JSON body. Their optional `times`
field supports sequential recorded responses. Collections support list/detail
reads, create, update, delete, required-field checks and declared-field search.
Snapshots are defensive copies; cookies, redirects and authorization headers
are not synthesized by the service adapter.

An explicit GraphQL fixture can replace `request.body` with
`"graphql": {"operationName":"Places","variables":{"page":1}}`. This matches
the name and exact JSON variables. It does not parse or execute a query.

## Advanced capture for a local demo

Use only an application you control with synthetic data in a clean profile.
Build with `npm run package:advanced` and load `dist-extension-advanced` as an
unpacked extension. This separate build requests Chrome's debugger permission.

1. Serve the demo on `http://127.0.0.1:PORT/`. Send the response header
   `X-Tourkit-Demo: public` only on approved static files and demo JSON.
   Do not mark private routes, credentialed services or real records public.
2. Enable **Record my local demo and reload this tab** before starting.
   The recorder attaches before reload. It stores supported public resources
   and JSON exchanges in a separate archive. Small POST, PUT, PATCH and
   DELETE bodies can include submitted synthetic values. The DOM mask does
   not remove them from the JSON. Headers and cookies are never fixture fields.
3. Stop, inspect the capture notes, then choose **Save trusted demo archive**.
   Save the .tourkit package to edit its JSON fixtures in Studio. The archive
   includes executable frontend code. Treat it like source code and review
   it separately. Only open a trusted archive you created yourself.
4. From this checkout with Playwright Chromium installed, run
   `npm run replay:demo -- --trust-local-demo local-demo.json`. Optionally add
   a reviewed `.tourkit` path to supply edited services. Press Alt+Shift+R to
   reset the client and service state. Close the window to finish.

The local runner intercepts browser requests before navigation, blocks service
workers and runs with browser networking disabled. It serves the recorded
files and simulates fetch and XHR. Unhandled API calls return 501. Exact
fixtures are single-use in capture order. Use collections for new values.
Optional archive fields `eventStreams` and `sockets` map paths to arrays of
JSON messages, for example `"sockets":{"/news":[{"city":"Accra"}]}`. These
replay finite sequences. Timing, real-time protocols and unvisited resources
require application-specific work. The archive is limited to 500 files and
500 fixtures with a combined budget of about 12 MB. It is not a security
sandbox for untrusted programs.

## Use one capture in an owned application

```ts
import { guideCapturedLesson } from "tourkit/browser-capture";
const guide = guideCapturedLesson(capture, {
  document,
  restore(step, reason) {
    if (reason === "reset") simulator.reset();
    demo.showScreen(step.id);
  },
});
// Call guide.destroy() when leaving the application.
```

The host renders the current state and handles real actions. Use unique
`data-tutorial-id` values or provide `find(target)` for custom widgets or frames.
Supply a real restore callback for Back, Retry and Reset. The controller only
observes actions and displays guidance. Wire the simulator into the demo client
before startup. Never connect practice submissions to a live service.

## Embedding Capture Studio or the learner

```tsx
import { CaptureStudio, BrowserCapturePlayer } from "tourkit/browser-capture-studio";
import { importBrowserCapture } from "tourkit/browser-capture";
import { createDefaultBrowserCaptureInteractiveExporter } from "tourkit/browser-capture-export";
import "tourkit/styles.css";

const capture = await importBrowserCapture(file); // File/Blob, bytes or JSON
const exportInteractive = createDefaultBrowserCaptureInteractiveExporter(
  new URL("./player-runtime.json", document.baseURI),
);

// Authoring
<CaptureStudio initialCapture={capture} exportInteractive={exportInteractive}
  onCaptureChange={(edited) => saveToYourOwnStore(edited)} />;

// Read-only learner view. `language` picks one of the lesson's translations.
<BrowserCapturePlayer capture={capture} language="fr" />;
```

The learner can also open in Watch, keep its place and report completion through
Tourkit's stores, and be listed in the lesson library. See
[Progress and completion](browser-capture/README.md#progress-and-completion).

`npm run build:capture-studio` generates the trusted `player-runtime.json` bundle.
The standalone editor, extension and existing Studio example serve it already.
A custom host must serve that generated file and configure the exporter; the
editor does not fetch executable code from a CDN. The existing workspace accepts
the same exporter as `exportCapturedInteractive`, and its capture entry can be
hidden with `browserCapture={false}`.

`CaptureStudio` is built from the shared `ui` controls, so it needs
`tourkit/styles.css` with its Tailwind utilities, and turns dark under a `.dark`
ancestor. Put that class on the root element: dialogs and menus open under
`<body>`. An exported learner page contains only the player's own rules.

Lower-level callers can use `createBrowserCaptureReplay` with a bundled rrweb
Replayer factory. See [browser-capture/README.md](browser-capture/README.md) for
controller methods and capture limits. All imported packages are validated;
archive entries, expanded sizes, checksums and nested JSON have bounded limits.

## Permissions, privacy and practical limits

The standard manifest requests `activeTab`, `scripting`, `storage` and `downloads`.
Installation grants no permanent all-sites access. Optional per-origin access is
requested when assets need it. CSS/images/fonts are fetched without credentials;
resources that cannot be bundled produce capture notes. Recorded resource URLs
use opaque identifiers; page metadata drops queries and fragments.

All form values and designated private regions are masked/excluded by default.
**Show form values and editable text** under **Privacy options** includes ordinary
values in one recording; passwords, one-time codes and private regions stay hidden.
Screenshots paint over those rectangles before persistence, cover embedded
frames, and are discarded if privacy geometry or the active page changes during
capture. Ordinary page text, image content and URL paths can still identify
people. **Masked** and **reviewed** describe workflow state, not anonymity or
synthetic data. There is no upload service in this implementation.

| Area | Current boundary |
| --- | --- |
| Site access | HTTP(S) pages permitted by Chrome; restricted browser pages cannot be captured |
| Navigation | New document segments on accessible pages; resume from the toolbar after a cross-origin interruption |
| Frames | Opaque/restricted frames become placeholders; every frame's screenshot pixels are masked |
| Shadow DOM | Open roots depend on rrweb support; closed components become placeholders |
| Canvas/WebGL/media | No general editable reconstruction; supported visible appearance may be available in screenshots |
| Screenshots | Visible viewport, after-action timing, bounded rate and size; stale captures can be omitted |
| Assets | CSS, raster images, fonts and external SVG converted to PNG where decoding succeeds. The DOM player excludes original scripts and HTML assets. |
| Capture budgets | 40 MiB events, 12 MiB assets, 2 MiB per asset, 10 MiB screenshots; additional package limits apply |
| Learner behavior | Visited/authored states and local field values; no inferred unseen application logic |
| Persistence | Local browser storage; export before clearing data or uninstalling |
| Distribution | Load-unpacked development build and installable ZIP; no Chrome Web Store publication implied |

The extension README in [apps/recorder-extension/](apps/recorder-extension/README.md)
contains additional operational details. Inspect capture notes and preview the
offline tutorial before sharing it.

## Verification

Use `npm run package:advanced && npm run test:advanced:browser` for the local demo build.

```sh
npm run check
npm test
npm run build
npm run build:examples
npm run build:capture-studio
npm run package:extension
npx playwright install chromium
npm run test:browser
npm run test:capture:browser
npm run test:reconstruction
npm run test:extension:browser
```

The capture browser tests assert real DOM interaction, document identity,
checkpoint input persistence, reset, target selection, no source requests or
script execution, editor recovery, package exchange and a local interactive HTML
export. The extension browser test loads a real MV3 build, records a local
workflow, checks pixel masking and data recovery, then opens and edits it in
Studio. Its disposable test manifest grants screenshot access because automation
cannot activate Chrome's toolbar `activeTab` grant. The distributed manifest is
asserted separately. Manual toolbar-permission and representative-site testing
remain part of preparing a store release.
