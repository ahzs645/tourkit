# Runtime support and compatibility

This describes the current integration contract. Instance factories separate
state; they do not imply that every DOM or transport arrangement is supported.
See [VERIFICATION.md](VERIFICATION.md) for measured browser/build evidence and
[README.md](README.md) for the public entrypoints.

## Supported composition

| Area | Current contract |
| --- | --- |
| Core | TypeScript/JavaScript schema, action, alias, check and replay logic without React or application imports |
| Browser UI | React and React DOM 19 (`^19.3.0` peers); ESM browser build targets ES2022 |
| Player | One active player per document, with real DOM anchors and immutable observable host snapshots |
| Studio | Same-origin parent workspace and instrumented stage iframe, with shared draft-store conventions |
| Capture | Same-origin stage replay; DOM capture in Studio or Chromium-native capture through the portable CLI |
| Browser recorder | Chrome 120+ Manifest V3; top-level HTTP(S) site access through activeTab, optional asset origins, durable local rrweb chunks |
| Captured website Studio | Versioned capture import, real DOM target editing, local autosave, package exchange and standalone interactive HTML |
| Captured website replay | Script-disabled nested iframe, sanitized DOM/CSS, bundled supported assets, recorded-state transitions and local input state |
| Simulated service | Explicit frontend API-client adapter; in-memory JSON fixtures/collections, deterministic reset, no network fallback |
| Draft persistence | Named IndexedDB database/store; memory implementation when IndexedDB is absent |
| Library | Arbitrary ordered section IDs; status records/adapters scoped to the intended app/user |
| Review | Optional environment/surface composition, local storage/in-memory fallback and portable file exchange |
| Tooling | Node 22 or later; Chromium and a local HTTP server capability for browser/native capture tests |

Automated browser acceptance exercises Chromium, desktop/narrow layouts and
nested deployment paths in the neutral examples. It is not a blanket browser
compatibility matrix or evidence for every application's CSS, controls and route
lifecycle. Audio recording also depends on the browser's media APIs and permission;
actions-only recording is available without a microphone.

## DOM and dialog policy

`TutorialDomPolicy` is supplied per player and capture run, and to Studio
through its environment:

| Member or export | Meaning |
| --- | --- |
| `applicationDialogSelector` | Semantic modals that block outside controls and own Escape |
| `floatingWindowSelector?` | Foreground windows used to disambiguate repeated anchors, without treating each window as a blocking modal |
| `stepExpectsDialog(step)` | Host predicate for a step expected to open a dialog around an outside anchor |
| `SEMANTIC_APPLICATION_DIALOG_SELECTOR` | Open native dialogs, `aria-modal="true"` and open ARIA dialog surfaces |
| `NEUTRAL_TUTORIAL_DOM_POLICY` | Semantic dialog discovery with no host window selector or snapshot-key assumptions |
| `DEFAULT_TUTORIAL_DOM_POLICY` | The neutral policy; used wherever no policy is passed |

A host whose controls repeat across floating windows, or whose steps open a
dialog around an outside control, spreads the neutral policy and adds its own
selector or predicate. Define that policy once and pass it everywhere the
workflow looks for controls:

- `TutorialPlayer` and `TutorialCaptureRun` (`domPolicy`).
- `TutorialStudioEnvironment.domPolicy`: Studio's stage overlay, focus picker,
  step navigation and screenshots, and the pictures an export takes.
- `captureNativeTutorial`/`runNativeCaptureCli` (`domPolicy`, or
  `defaults.domPolicy` for the CLI wrapper).
- Direct calls to `findTutorialAnchor`, `waitForTutorialAnchor` and
  `observeTutorialAnchor`.

A place left out falls back to the neutral policy, so a control repeated in a
floating window counts as ambiguous there. The full Studio example defines its
project policy in one host-owned file.

The following are **not guaranteed** by the current implementation:

- Multiple simultaneous active players in one document. Driver/UI queries and
  focus behavior remain document-scoped even when storage/buses are independent.
- Shadow DOM anchor traversal or an arbitrary custom portal root.
- Correct overlay stacking/input behavior above native top-layer dialogs and
  popovers. Recognizing an open `<dialog>` does not prove top-layer integration.
- Cross-origin Studio, seeking, screenshot capture or shared draft access.
- A runnable clone of an arbitrary application's original JavaScript and services.
  The captured-website player separately supports offline **recorded interface
  states**; its safe DOM reconstruction does not restore the source application's
  business logic.

Use the existing dialog/surface markers and browser checks for supported modal,
portaled dropdown, nested scrolling and keyboard behavior. Extending a selector
alone is insufficient evidence for one of the unsupported arrangements.

## Scope services deliberately

Construct services once for the intended app/user/run and dispose subscriptions
when that scope ends. Avoid recreating a progress store on each render. Changing
`TutorialPlayer.progressStore` switches its runtime scope and clears the old run's
in-memory aliases/progress before loading the new scope.

`createTutorialActionBus` gives an independent observed-action stream; pass its
bound subscription to the player and its object through
`TutorialSessionIntegration.actionBus`. `createTutorialSurfaceRegistry` gives
independent reported surface state; `useReportTutorialSurface` accepts a registry.
`createTutorialReviewStepStore` gives an independent current-step channel; pass
its `reportStep` to `onStepChange` and the same store to `TutorialReviewLayer`.
Reset that channel for a new run. Omitted services fall back to shared module-level defaults.

A namespace is an application-owned record prefix, **not a security boundary**.
Same-origin scripts can access browser storage regardless of namespace. There is
no built-in authentication, tenant authorization, server synchronization or user
account migration. The host chooses safe demonstration data, account-switch
behavior and cleanup/retention rules.

## Storage and wire identifiers

Tutorial storage factories build keys with one rule. Without a namespace a key
is `tourkit:<name>`; with a namespace it is `<namespace>:tutorial:<name>`, the
namespace URI-encoded first.

| Data | Location and key without a namespace | Scoped factory |
| --- | --- | --- |
| Interrupted player run (a captured lesson only when given a store) | Session storage, `tourkit:progress:<id>` | `createTutorialProgressStore` |
| Lesson completion | Local storage, `tourkit:completions` | `createTutorialCompletionStore` |
| Reusable editorial blocks | Local storage, `tourkit:content-templates` | `createTutorialContentTemplateStore` |
| Saved step sets | Local storage, `tourkit:step-sets` | `createTutorialStepSetStore` |
| Export options | Local storage, `tourkit:export-settings` | `createTutorialExportPreferences` |
| Export presets | Local storage, `tourkit:export-presets` | `createTutorialExportPresetProfile` |
| Narration recording mode | Local storage, `tourkit:narration` | None |
| Studio layout (panel width/visibility, timeline, stage zoom, overlay, follow-step view) | Local storage, `tourkit:studio-*` | None |
| Editable drafts | IndexedDB, database `tourkit-studio`, store `drafts` | `createDefaultTutorialDraftStore` |
| Captured website edits | IndexedDB, database `tourkit-capture-studio`, stores `drafts` and `metadata` | Capture Studio autosave on its current origin |
| Recorder sessions | Extension IndexedDB, database `tourkit-browser-recorder-v1`, stores `sessions`, `chunks` and `assets` | Recorder extension storage adapter |
| Reviewer identity, reviews and inbox | Local storage under the `tourkit-review` namespace | `createReviewStorage`, `createReviewInboxStore`, `createReviewEnvironment` |

A host can supply a lazy storage provider instead of the browser default.
Naming a new namespace or database creates a separate scope; it does not move
existing data. Draft storage is shared by Studio, its stage and capture, so all
three must use compatible names and implementations.

The progress record is `{ version: 2, stepId, revision, stepIndex,
previousStepIds, mode, aliases, savedAt }`. `stepId` and the lesson
`revision` locate the step; `stepIndex` is for display; `previousStepIds` is
the fallback when a later revision removes `stepId` (the nearest earlier ID
that still exists). A record without `stepId` comes from an earlier version:
it resumes only when the store's `legacyRevision(tutorialId)` returns the
current lesson revision, and is otherwise ignored, so the run starts over.

The completion map holds, per lesson, `{ completedAt, mode, modes }`. `modes`
keeps each mode's latest finish (`completedAt`, optional `revision`), so Watch
and Practice completions never overwrite each other. `completedAt` and `mode`
summarize the Practice finish when there is one, otherwise Watch, for readers
that predate `modes`; a record with only those fields is read as that mode's
completion.

Progress/completion `.subscribe` reports same-document writes across matching
instances (through a `tourkit:storage-change` window event) and relevant
browser `storage` events. Progress remains session/tab storage by default.
Local-storage completion can update other tabs. Stopping or finishing clears an
interrupted run; completion is marked separately by the host's completion
handler. Storage failures must not prevent the learner from finishing, but this
does not guarantee persistence when browser storage is blocked or full.

Review has its own `createReviewStorage`, `createReviewInboxStore` and
`createReviewEnvironment` contracts. The review factories accept key functions,
so a host can keep its own historical keys. Review's in-memory fallback keeps
current feedback when storage cannot persist it. See the
[review contract](review/README.md) for merge/import behavior.

Other identifiers on the wire or in the DOM:

| Identifier | Value |
| --- | --- |
| Studio/stage iframe protocol | `tourkit-v1` |
| Capture handshake protocol | `tourkit-capture-v1` |
| Browser capture file format | `tourkit-browser-capture`, version `1` |
| Recorder extension messages | `tourkit-recorder-v1` |
| Overlay CSS classes | `tourkit-ring`, `tourkit-pointer`, `tourkit-surface`, `tourkit-popover`, `tourkit-step-card`, `tourkit-step-actions` |
| Overlay CSS variables | `--tourkit-*` |
| Studio stage overlay element id | `tourkit-stage-overlay` |
| Review feedback file format and HTML data id | `tourkit-review-feedback` |
| Review handoff messages | `tourkit-review-ready`, `tourkit-review-bundle` |
| Review annotation URNs | `urn:tourkit:` |
| Share token prefix | `t1` |

Review files written before the rename, in the `webforms-review-feedback`
format (and the matching HTML data id), are still read; they are never written.
A review picture's confirmation is written as `noSensitiveData: true`; the
earlier `noPatientData: true` is read as the same thing. See the
[review contract](review/README.md#file-and-compatibility-contracts) for what an
older reader does with a new file.
Tourkit does not read browser storage written under pre-release keys. A host
with such data migrates it itself.

## Manifest and protocol compatibility

Manifest version 1 has fixed view-context keys (see
[Current limitations](#current-limitations)); its fixture/path/hash launch
structure is also fixed.
Action IDs, snapshot outcome paths and the track are application-defined. A
track is any identifier (letters, numbers, dots, colons, underscores, hyphens)
and defaults to `getting-started`. The host lists the tracks Studio offers in
`TutorialStudioEnvironment.tracks`; a lesson whose track is not listed keeps it,
and Studio shows its ID. A Tourkit from before tracks were open refuses a
manifest, draft or shared link that names a track outside its original five. A
library section such as `purchasing` or `observatory` is an independent
presentation ID and need not match a track.

Share tokens, draft formats and review bundle fields are kept readable through
compatibility readers. Changing a wire or storage identifier requires an
explicit compatibility plan.

The share codec's allowlist constrains accepted launch paths/hash keys. The
iframe/capture handshake validates origin/source/token as appropriate. These
mechanisms do not turn local lessons into signed trusted documents or establish
cross-origin Studio support.

## Assets, evidence and offline behavior

Default PDF exports use bundled Roboto. Alternate Liberation Sans is available
only when the host supplies all four font URLs and serves them successfully.
The same host owns base-path resolution for stage URLs, routes and other assets.
The pinned sharing distribution and its notices ship with Tourkit.

HTML guides and SCORM reading courses can be offline documents. Interactive HTML
needs `TutorialExportRuntime.interactive`; it is unavailable when no host bundle
provider is configured. Shared lesson links need the recipient's compatible host
application. They omit screenshots and recorded narration, while permitted
same-site narration references still need their served assets. Local draft storage
does not itself make that host application available offline.

Captured websites have a separate format and runtime. The bundled Capture Studio
and Chrome extension provide their own prebuilt interactive player, so those
exports need no original application host. Replay uses captured DOM states and
embedded assets; it blocks source scripts, navigation, forms and remote resource
loading. Unsupported or missing assets remain capture notes. A privacy label
does not certify anonymity, and changing a text node does not remove its copies
from every screenshot or state. See [CHROME_RECORDER.md](CHROME_RECORDER.md) and
[browser-capture/README.md](browser-capture/README.md).

Static validation and screenshot fingerprints report declared contracts and
changes. A current fingerprint is not proof of correctness or authenticity.
Practice and Watch must both be exercised in the host, and generated screenshots
and documents need visual review. The validation report states these limits;
checks against the host's own documentation remain the host's responsibility.

## Current limitations

Some vocabulary from Tourkit's first host is still in the code. These are
known, and are candidates for a versioned change:

- **View-context keys.** The v1 keys (`workspace.activeTab`,
  `host.emulator`, `host.module`, `host.node`, `host.view`, `host.tab`,
  `host.page`, `host.menu`, `host.browserTab`, `host.dialog`) are fixed. Map
  your screens onto them.
- **Capture gradients.** The DOM screenshot renderer corrects cell gradients
  only in `.pb-dw__table`, a table class of the first host. Other tables are
  photographed without that correction.
- **Host-drawn cards.** With `renderCard`, Tourkit leaves the card element
  unstyled apart from its position, and does not scroll or clip it. A card
  taller than the space beside its control is the host's to constrain.
  `--tourkit-arrow-offset` is set only for an attached card on one side of its
  control, not for docked, centred or corner-placed cards.
- **Prepare actions.** `step.prepare` must be repeatable navigation. The player
  runs it on every entry, so a host executor guards anything that must
  happen once.
- **Review anchors and kinds.** `REVIEW_ANCHOR_ATTRIBUTES` lists
  `data-field-id` together with a few renderer-specific `data-*` attributes
  from the first host; surfaces can anchor to any `data-*` attribute. The
  built-in subject kinds are `form`, `tutorial` and `emr`; other hosts use their
  own lowercase kind IDs.
- **Review wire fields.** A bundle describes its subject under a `form` key,
  and its parts under `fields`, `fieldId` and `fieldFingerprint`, whatever the
  subject kind. The names are part of the file format.
