"use client";

import { tutorialContextMatches } from "../core/view-context";
import { TUTORIAL_MODE_LABELS, TUTORIAL_MODE_OPTIONS } from "../core/mode-labels";
import { BuilderSelect } from "../ui/builder-select";
import {
  ChevronDown,
  Copy,
  Eye,
  RotateCcwClock,
  Redo2,
  Undo2,
  Download,
  FolderOpen,
  Link2,
  Mic,
  MoreHorizontal,
  MousePointerClick,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
  MessageSquareText,
} from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import clsx from "clsx";
import { Button } from "../ui/button";
import { TutorialExportDialog } from "../components/tutorial-export-dialog";
import { TutorialShareDialog } from "../components/tutorial-share-dialog";
import { stampTutorialScreenshot } from "../core/screenshot";
import { screenshotFingerprintForStep } from "./screenshot-review";
import { Modal } from "../ui/modal";
import { Checkbox } from "../ui/checkbox";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { ContextMenu } from "../ui/context-menu";
import { PanelResizeHandle } from "../ui/panel-resize-handle";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import type { TutorialCardSize, TutorialMode } from "../core/schema";
import {
  addDraftChapter,
  deleteDraftChapter,
  deleteDraftStep,
  duplicateDraftStep,
  moveDraftChapter,
  moveDraftStep,
  moveDraftStepTo,
  splitDraftStep,
  stepChapterId,
  suggestedCheckForStep,
  updateDraftChapter,
  updateDraftStep,
  type SubscribeToTutorialActions,
  type TutorialDraftStore,
  type TutorialRecordingDraft,
  type TutorialVisualRecorderAdapter,
} from "../recording";
import { LessonSetupEditor } from "./lesson-setup-editor";
import { CARD_PLACEMENTS, CARD_SIZES, ChaptersEditor, Field, JsonInput, StepEditor, formatTime } from "./step-editor";
import { OutlineDialog } from "./outline-dialog";
import { StepRail } from "./step-rail";
import { Timeline } from "./timeline";
import {
  useStudioDraft,
  STAGE_ZOOM_LEVELS,
  STAGE_ZOOM_MIN,
  PANEL_WIDTH_MIN,
  PANEL_WIDTH_MAX,
} from "./use-studio-draft";
import { useStudioRecording, menuAnchor, formatZoom, downloadBlob, safeFilename } from "./use-studio-recording";

export { fitStageZoom } from "./use-studio-draft";

export type PanelTab = "steps" | "chapters" | "library" | "settings";
const PANEL_TABS: ReadonlyArray<{ id: PanelTab; label: string }> = [
  { id: "steps", label: "Steps" },
  { id: "chapters", label: "Chapters" },
  { id: "library", label: "Library" },
  { id: "settings", label: "Settings" },
];

/**
 * A toolbar button's words, folded to the icon below `from` so the toolbar
 * stays one row; the button keeps the words as its aria-label.
 */
const LABEL_FROM = { xl: "hidden xl:inline", "2xl": "hidden 2xl:inline" } as const;
const PAD_BELOW = { xl: "max-xl:px-2.5", "2xl": "max-2xl:px-2.5" } as const;
function toolbarLabel(label: string, from: keyof typeof LABEL_FROM = "2xl") {
  return {
    "aria-label": label,
    title: label,
    className: PAD_BELOW[from],
    children: <span className={LABEL_FROM[from]}>{label}</span>
  };
}

/** The launch hash without the studio's own authoring flag, for the editor. */
function editableHash(hash: Record<string, string | number | boolean>): string {
  const { tutorialAuthor: _authoring, ...rest } = hash;
  return JSON.stringify(rest);
}

/**
 * How large the stage is drawn. "fit" shrinks a stage that paints a fixed
 * window (a desktop emulator) until the whole window shows, and is 100% otherwise; a number
 * is a fixed zoom. Zoom only scales the frame: the interface inside lays out
 * at the larger size, so overlays, picking and capture stay in its own
 * coordinates.
 */
export type StageZoom = "fit" | number;

export interface TutorialStudioProps {
  initialDraft?: TutorialRecordingDraft;
  /** Explicit selection for controlled workspaces. Undefined keeps the legacy ?open= behavior. */
  openDraftId?: string | null;
  /** Defaults to the canonical application action bus. */
  subscribeToActions?: SubscribeToTutorialActions;
  /** Optional root-app URL. When omitted it is derived from draft.launch. */
  sourceUrl?: string | ((draft: TutorialRecordingDraft) => string);
  draftStore?: TutorialDraftStore;
  visualRecorder?: TutorialVisualRecorderAdapter;
  className?: string;
  /** Leading toolbar content, such as the host page's back link. */
  toolbarStart?: ReactNode;
  toolbarEnd?: ReactNode;
  onDraftChange?: (draft: TutorialRecordingDraft) => void;
}

export function TutorialStudio(props: TutorialStudioProps) {
  const authoringModel = useStudioDraft(props);
  const recording = useStudioRecording(authoringModel);
  const { className, toolbarStart, toolbarEnd } = props;
  const [outlineOpen, setOutlineOpen] = useState(false);
  const {
    iframeRef, focusPicker, setDraft, setFocusPicker, setMessage, pickingStepId, setPickingStepId,
    draft, status, preview, environment, stepNavigationRef, pendingStepViewRef, liveView,
    setSelectedStepId, setPanelTab, setExpandAll, followStepView, audioRef, overlay, stageFrameKey,
    narrationMode, screenshotCaptureRef, saveState, redo, undo, setPanelHidden, panelHidden,
    setVersionMenu, setPreview, stage, setPendingStage, windowSize, fitZoom, zoom, setOpenMenu,
    exportOpen, setExportOpen, shareOpen, setShareOpen, screenshotsOpen, setScreenshotsOpen,
    selectedScreenshotIds, message, setSelectedScreenshotIds, recordMenu, setRecordMenu, openMenu,
    WORKSPACE_STAGE, HOST_EMULATOR_MANIFESTS, pendingStage, historySize, versionMenu, versions,
    moreMenu, setMoreMenu, StudioReviewHost, importInputRef, panelWidth, resolvedSourceUrl,
    hostManifest, stopPreview, previewMode, setPreviewMode, startPreview, setFollowStepViewSetting,
    updateOverlay, stageBoxRef, stageReady, audioPlaying, audioTimeMs, timelineCollapsed,
    setTimelineCollapsed, stageZoom, setPanelWidth, panelTab, audioUrl, setAudioPlaying,
    setAudioTimeMs, TUTORIAL_TRACKS, expandAll, fixtureAnchors, WORKSPACE_SNAPSHOT_PATHS, anchorRects,
  } = authoringModel;
  const {
    captureAndReport, staleScreenshotIds, missingScreenshotIds, screenshotRows, endRecording,
    toggleRecordingPause, beginRecording, selectedStep, showOpenMenu, openMenuItems,
    requestStageChange, stageLabel, newDraft, saveDraft, showVersionMenu, restoreVersion, focusStep,
    previewDraft, copyAiEditingPrompt, exportDraft, exportManifest, clearRecording, deleteLocalDraft,
    importDraft, shipped, shippedState, selectedIndex, stepStageZoom, changeStageZoom, updateMetadata,
    prerequisiteTutorialsLoading, unknownPrerequisites, insertAndFocus, captureStepScreenshot,
    captureSelectedScreenshots, goToStepView,
  } = recording;

  return (
    <section className={clsx("flex flex-col", className)} aria-label="Tutorial studio">
      {outlineOpen && <OutlineDialog title="Add steps from text" action="Add" store={environment.stepSets} onClose={() => setOutlineOpen(false)} onAdd={({ title, steps }) => {
        setOutlineOpen(false);
        if (title && !draft.steps.length && draft.title === "Untitled tutorial") updateMetadata({ title });
        setPanelTab("steps");
        insertAndFocus(selectedStep?.id ?? null, steps);
        setMessage(`${steps.length} ${steps.length === 1 ? "step" : "steps"} added. Attach an action or anchor to each one that needs it.`);
      }} />}
      {exportOpen && <TutorialExportDialog source={{ draft }} onClose={() => setExportOpen(false)} />}
      {shareOpen && <TutorialShareDialog source={{ draft }} onClose={() => setShareOpen(false)} />}
      {screenshotsOpen && <Modal open size="xl" busy={status === "capturing"} onClose={() => setScreenshotsOpen(false)}>
        <Modal.Header title="Review screenshots" description="Compare each saved image with its instruction. Changed steps are flagged; images without capture metadata have unknown freshness." />
        <Modal.Body className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={status !== "idle" || !selectedScreenshotIds.size} onClick={() => void captureAndReport(draft.steps.filter((step) => selectedScreenshotIds.has(step.id) && step.action).map((step) => step.id))}>Regenerate selected</Button>
            <Button size="sm" disabled={status !== "idle" || !staleScreenshotIds.length} onClick={() => void captureAndReport(staleScreenshotIds)}>Regenerate stale ({staleScreenshotIds.length})</Button>
            <Button size="sm" disabled={status !== "idle" || !missingScreenshotIds.length} onClick={() => void captureAndReport(missingScreenshotIds)}>Capture missing ({missingScreenshotIds.length})</Button>
          </div>
          <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{message}</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {screenshotRows.map(({ step, stale }, index) => <article key={step.id} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <Checkbox aria-label={`Select screenshot ${index + 1}`} checked={selectedScreenshotIds.has(step.id)} disabled={status !== "idle" || !step.action || step.screenshotMode === "none"}
                  onChange={(event) => setSelectedScreenshotIds((current) => { const next = new Set(current); if (event.target.checked) next.add(step.id); else next.delete(step.id); return next; })} />
                {index + 1}. {step.title}
              </label>
              <p className="whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">{step.instruction}</p>
              {step.screenshot ? <>
                <img src={step.screenshot.dataUrl} alt={step.screenshot.alt} className="h-auto w-full rounded border border-slate-200" />
                <p className={clsx("text-xs", stale ? "font-semibold text-amber-700 dark:text-amber-300" : "text-slate-500")}>
                  {stale ? "Changed since capture — regenerate or replace." : !step.screenshot.provenance?.stepFingerprint ? "Freshness unknown — imported or older capture." : "Matches the current step."}
                  {step.screenshot.provenance?.reviewedAt ? " Reviewed." : " Not reviewed yet."}
                  {step.screenshotMode === "none" ? " Omitted from guides." : ""}
                </p>
                <Button size="sm" variant="ghost" disabled={status !== "idle" || stale} onClick={() => setDraft((current) => {
                  const image = current.steps.find((entry) => entry.id === step.id)?.screenshot;
                  if (!image) return current;
                  return updateDraftStep(current, step.id, { screenshot: stampTutorialScreenshot(image, {
                    ...(image.provenance ?? { engine: "import", capturedAt: new Date().toISOString() }), reviewedAt: new Date().toISOString(),
                  }) });
                })}>Mark reviewed</Button>
              </> : <p className="text-xs text-slate-500">{step.screenshotMode === "none" ? "Text-only step." : "No saved screenshot."}</p>}
              {!step.action && step.screenshotMode !== "none" && <p className="text-xs text-slate-500">Capture the current interface or upload an image in the step editor.</p>}
            </article>)}
          </div>
        </Modal.Body>
        <Modal.Footer>{status === "capturing" ? <Button onClick={() => screenshotCaptureRef.current?.abort()}>Cancel capture</Button> : <Button onClick={() => setScreenshotsOpen(false)}>Close</Button>}</Modal.Footer>
      </Modal>}
      {/* One row: the stage is what authors watch, so the toolbar keeps only
          the everyday actions and folds the rest into More. */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
        {toolbarStart}
        {status === "recording" || status === "paused" ? (
          <>
            <Button variant="danger" onClick={endRecording} leftIcon={<Square className="h-4 w-4" />}>Stop recording</Button>
            <Button onClick={toggleRecordingPause} leftIcon={status === "paused" ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}>{status === "paused" ? "Resume recording" : "Pause recording"}</Button>
          </>
        ) : (
          <div className="inline-flex" role="group" aria-label="Record tutorial">
            <Button
              variant="primary"
              className="rounded-r-none"
              onClick={() => void beginRecording()}
              disabled={status !== "idle" || preview !== null}
              leftIcon={narrationMode === "voice" ? <Mic className="h-4 w-4" /> : <MousePointerClick className="h-4 w-4" />}
              title={draft.steps.length ? "Append actions while keeping existing steps and narration" : narrationMode === "voice" ? "Record narration and actions" : "Record actions only, no microphone"}
            >
              {draft.steps.length ? "Append actions" : narrationMode === "voice" ? "Record tutorial" : "Record actions only"}
            </Button>
            <Button
              variant="primary"
              iconOnly
              className="rounded-l-none border-l border-white/30"
              aria-label="Recording options"
              aria-haspopup="menu"
              aria-expanded={recordMenu !== null}
              disabled={status !== "idle" || preview !== null}
              onClick={(event) => setRecordMenu(menuAnchor(event.currentTarget))}
              leftIcon={<ChevronDown className="h-4 w-4" />}
            />
          </div>
        )}
        <ContextMenu
          open={recordMenu !== null}
          x={recordMenu?.x ?? 0}
          y={recordMenu?.y ?? 0}
          ariaLabel="Recording options"
          onClose={() => setRecordMenu(null)}
          items={[
            {
              id: "voice",
              label: draft.steps.length ? "Replace recording with narration (microphone)" : "Record with narration (microphone)",
              icon: <Mic className="h-3.5 w-3.5" />,
              onSelect: () => void beginRecording("voice", "replace")
            },
            {
              id: "actions-only",
              label: draft.steps.length ? "Replace recording with actions only" : "Record actions only (no microphone)",
              icon: <MousePointerClick className="h-3.5 w-3.5" />,
              onSelect: () => void beginRecording("actions-only", "replace")
            },
            { id: "append", label: "Append actions (keep existing narration)", disabled: !draft.steps.length,
              onSelect: () => void beginRecording("actions-only", "append") },
            { id: "insert", label: "Record actions after selected step", disabled: !selectedStep,
              onSelect: () => selectedStep && void beginRecording("actions-only", { afterStepId: selectedStep.id }) },
          ]}
        />
        <Button
          onClick={(event) => void showOpenMenu(event.currentTarget)}
          disabled={status !== "idle"}
          aria-haspopup="menu"
          aria-expanded={openMenu !== null}
          leftIcon={<FolderOpen className="h-4 w-4" />}
          {...toolbarLabel("Open")}
        />
        <ContextMenu
          open={openMenu !== null}
          x={openMenu?.x ?? 0}
          y={openMenu?.y ?? 0}
          ariaLabel="Open a tutorial"
          onClose={() => setOpenMenu(null)}
          items={openMenuItems}
        />
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <span className="hidden 2xl:inline">Stage</span>
          <BuilderSelect
            aria-label="Tutorial stage"
            value={stage}
            disabled={status !== "idle" || preview !== null}
            onChange={requestStageChange}
            controlClassName="h-9 w-52 text-xs"
            options={[
              { value: WORKSPACE_STAGE, label: environment.defaultStageLabel },
              ...HOST_EMULATOR_MANIFESTS.map((manifest) => ({ value: manifest.id, label: manifest.label })),
            ]}
          />
        </label>
        <ConfirmDialog
          open={pendingStage !== null}
          title={`Start a new tutorial on ${pendingStage ? stageLabel(pendingStage) : ""}?`}
          description={
            <>
              Changing the stage starts a fresh draft. “{draft.title || "Untitled tutorial"}” is saved locally first
              {saveState.status === "dirty" || saveState.status === "saving" ? " (it has unsaved changes)" : ""}, keeps a
              version, and stays available under Open.
            </>
          }
          confirmLabel="Save and switch"
          cancelLabel="Keep editing"
          onCancel={() => setPendingStage(null)}
          onConfirm={() => {
            const next = pendingStage;
            setPendingStage(null);
            if (next) void newDraft(next);
          }}
        />
        <Button
          iconOnly
          variant="ghost"
          aria-label="Undo"
          title="Undo (⌘Z)"
          disabled={historySize.past === 0}
          onClick={undo}
          leftIcon={<Undo2 className="h-4 w-4" />}
        />
        <Button
          iconOnly
          variant="ghost"
          aria-label="Redo"
          title="Redo (⇧⌘Z)"
          disabled={historySize.future === 0}
          onClick={redo}
          leftIcon={<Redo2 className="h-4 w-4" />}
        />
        <Button onClick={saveDraft} leftIcon={<Save className="h-4 w-4" />} {...toolbarLabel("Save draft")} />
        <Button
          onClick={(event) => void showVersionMenu(event.currentTarget)}
          aria-haspopup="menu"
          aria-expanded={versionMenu !== null}
          leftIcon={<RotateCcwClock className="h-4 w-4" />}
          {...toolbarLabel("Versions")}
        />
        <ContextMenu
          open={versionMenu !== null}
          x={versionMenu?.x ?? 0}
          y={versionMenu?.y ?? 0}
          ariaLabel="Saved versions"
          onClose={() => setVersionMenu(null)}
          items={
            versions.length
              ? versions.map((entry) => ({
                  id: entry.id,
                  label: `${new Date(entry.updatedAt).toLocaleString()} · ${entry.title}`,
                  onSelect: () => void restoreVersion(entry.id),
                }))
              : [{ id: "none", label: "No saved versions yet", onSelect: () => undefined, disabled: true }]
          }
        />
        <Button onClick={() => setExportOpen(true)} disabled={status !== "idle"} leftIcon={<Download className="h-4 w-4" />} {...toolbarLabel("Export…", "xl")} />
        <Button onClick={() => setScreenshotsOpen(true)} disabled={status !== "idle" || !draft.steps.length} leftIcon={<Eye className="h-4 w-4" />} {...toolbarLabel("Review screenshots", "2xl")} />
        <Button onClick={() => setShareOpen(true)} disabled={status !== "idle"} leftIcon={<Link2 className="h-4 w-4" />} {...toolbarLabel("Share link…", "xl")} />
        <Button
          iconOnly
          variant="ghost"
          aria-label="More actions"
          title="More actions"
          aria-haspopup="menu"
          aria-expanded={moreMenu !== null}
          onClick={(event) => setMoreMenu(menuAnchor(event.currentTarget))}
          leftIcon={<MoreHorizontal className="h-4 w-4" />}
        />
        {StudioReviewHost && <StudioReviewHost draft={draft} onFocusStep={focusStep} />}
        <ContextMenu
          open={moreMenu !== null}
          x={moreMenu?.x ?? 0}
          y={moreMenu?.y ?? 0}
          ariaLabel="More actions"
          onClose={() => setMoreMenu(null)}
          items={[
            { id: "preview-workspace", label: "Preview in workspace", icon: <Play className="h-3.5 w-3.5" />, onSelect: () => void previewDraft() },
            { id: "outline", label: "Add steps from text…", icon: <Plus className="h-3.5 w-3.5" />, disabled: status !== "idle" || preview !== null, onSelect: () => setOutlineOpen(true) },
            { id: "copy-ai-prompt", label: "Copy AI prompt", icon: <Copy className="h-3.5 w-3.5" />, onSelect: () => void copyAiEditingPrompt() },
            // Feedback reviewers sent back from review links (Share link… › Review) and from the emulators.
            ...(environment.review?.openInbox ? [{ id: "review-feedback", label: "Review feedback", icon: <MessageSquareText className="h-3.5 w-3.5" />, onSelect: environment.review.openInbox }] : []),
            { kind: "separator", id: "files-sep" },
            { id: "export-draft", label: "Export draft", icon: <Download className="h-3.5 w-3.5" />, onSelect: () => void exportDraft() },
            { id: "export-manifest", label: "Export manifest", icon: <Download className="h-3.5 w-3.5" />, onSelect: exportManifest },
            { id: "import", label: "Import…", icon: <Upload className="h-3.5 w-3.5" />, onSelect: () => importInputRef.current?.click() },
            { kind: "separator", id: "danger-sep" },
            {
              id: "clear-recording",
              label: "Clear recording",
              icon: <Square className="h-3.5 w-3.5" />,
              disabled: status !== "idle" || (!draft.steps.length && !draft.audio),
              onSelect: () => void clearRecording()
            },
            {
              id: "delete-local",
              label: "Delete local copy",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              disabled: status !== "idle",
              onSelect: () => void deleteLocalDraft()
            }
          ]}
        />
        <input ref={importInputRef} type="file" accept="application/json,.json" hidden onChange={importDraft} />
        {toolbarEnd}
        {/* Grows into the leftover room and truncates, so a long message never
            wraps the toolbar onto a second row. */}
        <span className="ml-auto flex min-w-32 flex-1 basis-0 items-center justify-end gap-3 text-xs text-slate-500">
          {shipped ? (
            <span
              data-testid="shipped-badge"
              className={clsx(
                "whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
                shippedState === "unchanged"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200"
                  : "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200"
              )}
              title={shippedState === "unchanged" ? "Exports to exactly what shipped in the catalog" : "Differs from the shipped catalog entry"}
            >
              {shippedState === "unchanged" ? "Shipped · unchanged" : shippedState === "modified" ? "Shipped · modified locally" : "Shipped · currently invalid"}
            </span>
          ) : (
            <span className="whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">Local draft</span>
          )}
          <span data-testid="save-state" aria-live="polite" className="whitespace-nowrap">
            {saveState.status === "saving" ? "Saving…" : saveState.status === "dirty" ? "Unsaved changes" : saveState.status === "error" ? "Could not save" : saveState.at ? `Saved ${new Date(saveState.at).toLocaleTimeString()}` : "Saved"}
          </span>
          <span role="status" className="min-w-0 truncate" title={message}>{message}</span>
        </span>
        <Button
          iconOnly
          variant="ghost"
          className="hidden lg:inline-flex"
          aria-label={panelHidden ? "Show tutorial panel" : "Hide tutorial panel"}
          aria-pressed={!panelHidden}
          title={panelHidden ? "Show the steps panel (⌘\\)" : "Hide the steps panel to give the stage the full width (⌘\\)"}
          onClick={() => setPanelHidden(!panelHidden)}
          leftIcon={panelHidden ? <PanelRightOpen className="h-4 w-4" /> : <PanelRightClose className="h-4 w-4" />}
        />
      </div>

      {/* Side by side from lg: the stage and the panel each scroll on their
          own and the page does not; stacked below lg, where the page scrolls. */}
      <div
        className={clsx(
          "relative grid min-h-0 flex-1 grid-cols-1 lg:grid-rows-[minmax(0,1fr)]",
          panelHidden ? "lg:grid-cols-[minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)_var(--studio-panel-width)]"
        )}
        style={{ "--studio-panel-width": `${panelWidth}px` } as CSSProperties}
      >
        <div className="flex min-h-[540px] flex-col border-r lg:min-h-0 border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-950">
          {/* The fixture URL is on hover (and shown on very wide screens) so
              the bar stays one row above the stage. */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-200 px-3 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
            <span className="min-w-24 flex-1 basis-0 truncate" title={resolvedSourceUrl}>
              {hostManifest ? `Live stage: ${hostManifest.label}` : "Live synthetic fixture"}
              <span className="ml-3 hidden font-mono 2xl:inline">{resolvedSourceUrl}</span>
            </span>
            {preview ? (
              <div className="ml-auto flex items-center gap-2" data-testid="preview-banner">
                <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-semibold text-brand-800 dark:bg-brand-500/15 dark:text-brand-100">
                  Previewing {preview.fromStepId ? `from step ${draft.steps.findIndex((step) => step.id === preview.fromStepId) + 1}` : "from the start"} · {TUTORIAL_MODE_LABELS[preview.mode]}
                </span>
                <Button size="sm" onClick={() => setPreview((current) => (current ? { ...current, nonce: Date.now() } : current))}>Restart</Button>
                <Button size="sm" variant="primary" onClick={stopPreview}>Back to authoring</Button>
              </div>
            ) : (
              <div role="group" aria-label="Preview" className="ml-auto flex items-center gap-2">
                <BuilderSelect
                  aria-label="Preview mode"
                  value={previewMode ?? draft.defaultMode}
                  onChange={(value) => setPreviewMode(value as TutorialMode)}
                  controlClassName="h-7 text-xs"
                  options={[...TUTORIAL_MODE_OPTIONS]}
                />
                <Button
                  size="sm"
                  leftIcon={<Eye className="h-3.5 w-3.5" />}
                  disabled={status !== "idle" || !selectedStep}
                  onClick={() => void startPreview(selectedStep?.id ?? null, previewMode ?? draft.defaultMode)}
                >
                  Preview from step {selectedStep ? selectedIndex + 1 : ""}
                </Button>
                <Button size="sm" disabled={status !== "idle" || !draft.steps.length} onClick={() => void startPreview(null, previewMode ?? draft.defaultMode)}>
                  Preview all
                </Button>
              </div>
            )}
            <div role="group" aria-label="Stage overlay" className={clsx("flex items-center gap-3", preview && "hidden")}>
              <label className="flex items-center gap-1.5">
                <Checkbox aria-label="Follow selected step’s view" checked={followStepView} disabled={status !== "idle" && status !== "navigating"}
                  onChange={(event) => { setFollowStepViewSetting(event.target.checked ? null : "0"); if (!event.target.checked) { stepNavigationRef.current?.cancel(); pendingStepViewRef.current = null; } }} />
                Follow step view
              </label>
              <label className="flex items-center gap-1.5" title="Highlight focused step">
                <Checkbox aria-label="Highlight focused step" checked={overlay.highlight} onChange={(event) => updateOverlay({ highlight: event.target.checked })} />
                Highlight
              </label>
              <label className="flex items-center gap-1.5" title="Keep step markers">
                <Checkbox aria-label="Keep step markers" checked={overlay.markers} onChange={(event) => updateOverlay({ markers: event.target.checked })} />
                Markers
              </label>
              <label className="flex items-center gap-1.5" title="Show card and arrow">
                <Checkbox aria-label="Show card and arrow" checked={overlay.card} onChange={(event) => updateOverlay({ card: event.target.checked })} />
                Card &amp; arrow
              </label>
            </div>
          </div>
          {/* Keyed on the URL: a src change alone did not always navigate the
              frame (opening one tutorial while another stage was still
              loading left the old stage in place), so a new URL gets a new element. */}
          {/* Zoomed out, the frame lays out at the box's size ÷ zoom and is
              scaled down into the box, so the interface sees a larger screen. */}
          <div ref={stageBoxRef} className="relative min-h-0 flex-1 overflow-hidden">
            {stageReady ? (
              <iframe
                key={stageFrameKey ?? undefined}
                ref={iframeRef}
                title="Tutorial recording fixture"
                src={resolvedSourceUrl}
                allow="microphone; autoplay"
                className="absolute left-0 top-0 origin-top-left border-0 bg-white"
                style={{
                  width: `${100 / zoom}%`,
                  height: `${100 / zoom}%`,
                  transform: zoom === 1 ? undefined : `scale(${zoom})`
                }}
              />
            ) : null}
          </div>
          <Timeline
            draft={draft}
            selectedStepId={selectedStep?.id ?? null}
            playheadMs={audioPlaying ? audioTimeMs : undefined}
            onSelect={focusStep}
            collapsed={timelineCollapsed}
            onCollapsedChange={setTimelineCollapsed}
            trailing={
              <div role="group" aria-label="Stage zoom" className="flex items-center gap-0.5">
                <Button
                  size="sm"
                  variant="ghost"
                  iconOnly
                  aria-label="Zoom stage out"
                  title="Zoom stage out"
                  disabled={zoom <= STAGE_ZOOM_MIN + 0.001}
                  onClick={() => stepStageZoom(-1)}
                  leftIcon={<ZoomOut className="h-3.5 w-3.5" />}
                />
                <BuilderSelect
                  aria-label="Stage zoom"
                  value={stageZoom === "fit" ? "fit" : String(stageZoom)}
                  onChange={(value) => changeStageZoom(value === "fit" ? "fit" : Number(value))}
                  controlClassName="h-7 w-28 text-xs"
                  options={[
                    { value: "fit", label: windowSize ? `Fit · ${formatZoom(fitZoom)}` : "Fit · 100%" },
                    ...STAGE_ZOOM_LEVELS.map((level) => ({ value: String(level), label: formatZoom(level) }))
                  ]}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  iconOnly
                  aria-label="Zoom stage in"
                  title="Zoom stage in"
                  disabled={zoom >= 1 - 0.001}
                  onClick={() => stepStageZoom(1)}
                  leftIcon={<ZoomIn className="h-3.5 w-3.5" />}
                />
              </div>
            }
          />
        </div>

        {/* Drag (or arrow-key) the divider to give the stage or the step list
            more room; the width is remembered per browser. */}
        {/* display: contents keeps the wrapper out of the grid's cells; the
            handle itself is absolutely positioned against the grid. */}
        <div className={clsx("hidden", !panelHidden && "lg:contents")}>
          <PanelResizeHandle
            label="tutorial steps"
            side="right"
            width={panelWidth}
            min={PANEL_WIDTH_MIN}
            max={PANEL_WIDTH_MAX}
            onResize={setPanelWidth}
            style={{ right: "calc(var(--studio-panel-width) - 8px)" }}
          />
        </div>

        <aside className={clsx("flex min-h-0 flex-col bg-white dark:bg-slate-900", panelHidden && "lg:hidden")}>
          <div role="tablist" aria-label="Tutorial panel" className="flex shrink-0 border-b border-slate-200 dark:border-slate-700">
            {PANEL_TABS.map((tab) => {
              const active = panelTab === tab.id;
              const count = tab.id === "steps" ? draft.steps.length : tab.id === "chapters" ? draft.chapters.length : null;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`studio-tab-${tab.id}`}
                  aria-selected={active}
                  aria-controls={`studio-panel-${tab.id}`}
                  onClick={() => setPanelTab(tab.id)}
                  className={clsx(
                    "flex-1 border-b-2 px-2 py-2 text-xs font-semibold",
                    active
                      ? "border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-200"
                      : "border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {tab.label}
                  {count !== null ? <span className="ml-1 font-normal opacity-60">{count}</span> : null}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id={`studio-panel-${panelTab}`}
            aria-labelledby={`studio-tab-${panelTab}`}
            className="min-h-0 flex-1 overflow-y-auto p-4"
          >
            {panelTab === "settings" ? (
              <>
              <div className="space-y-3">
            <Field label="Tutorial title">
              <Input value={draft.title} onChange={(event) => updateMetadata({ title: event.target.value })} />
            </Field>
            <Field label="Description">
              <Textarea rows={2} value={draft.description} onChange={(event) => updateMetadata({ description: event.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Default mode">
                <BuilderSelect
                  value={draft.defaultMode}
                  onChange={(nextValue) => updateMetadata({ defaultMode: nextValue as "autoplay" | "practice" })}
                  controlClassName="h-8 text-xs"
                  options={[...TUTORIAL_MODE_OPTIONS]}
                />
              </Field>
              <Field label="Highlight style">
                <BuilderSelect
                  value={draft.spotlightStyle}
                  onChange={(nextValue) => updateMetadata({ spotlightStyle: nextValue as "dim" | "glow" })}
                  controlClassName="h-8 text-xs"
                  options={[{ value: "dim", label: "Dim background" }, { value: "glow", label: "Yellow glow" }]}
                />
              </Field>
              <Field label="Interaction">
                <BuilderSelect
                  value={draft.interaction}
                  onChange={(nextValue) => updateMetadata({ interaction: nextValue as "free" | "guided" })}
                  controlClassName="h-8 text-xs"
                  options={[{ value: "free", label: "Whole workspace" }, { value: "guided", label: "Highlighted control only" }]}
                />
              </Field>
              <Field label="Tutorial id">
                <Input aria-label="Tutorial id" value={draft.id} onChange={(event) => updateMetadata({ id: event.target.value })} />
              </Field>
              <Field label="Fixture">
                {hostManifest ? (
                  <BuilderSelect
                    aria-label="Stage fixture"
                    value={draft.launch.fixture}
                    onChange={(nextValue) => updateMetadata({ launch: { ...draft.launch, fixture: nextValue } })}
                    controlClassName="h-8 text-xs"
                    options={hostManifest.fixtures.map((fixture) => ({ value: fixture.id, label: fixture.label }))}
                  />
                ) : (
                  <Input value={draft.launch.fixture} onChange={(event) => updateMetadata({ launch: { ...draft.launch, fixture: event.target.value } })} />
                )}
              </Field>
              {hostManifest ? null : (
                <Field label="Launch hash (JSON)">
                  <JsonInput
                    aria-label="Launch hash"
                    value={editableHash(draft.launch.hash)}
                    onValid={(parsed) => {
                      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The hash must be an object.");
                      const authoring = draft.launch.hash.tutorialAuthor;
                      updateMetadata({
                        launch: {
                          ...draft.launch,
                          hash: { ...(parsed as Record<string, string | number | boolean>), ...(authoring === undefined ? {} : { tutorialAuthor: authoring }) }
                        }
                      });
                    }}
                  />
                </Field>
              )}
            </div>

              </div>
              {audioUrl && (
            <div className="my-4 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <Button
                  iconOnly
                  aria-label={audioPlaying ? "Pause narration" : "Play narration"}
                  onClick={() => {
                    const audio = audioRef.current;
                    if (!audio) return;
                    if (audio.paused) void audio.play(); else audio.pause();
                  }}
                >
                  {audioPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </Button>
                <div>
                  <div className="text-sm font-semibold">Recorded narration</div>
                  <div className="text-xs text-slate-500">{formatTime(draft.audio?.durationMs ?? 0)}</div>
                </div>
                <Button
                  className="ml-auto"
                  size="sm"
                  onClick={() => draft.audio && downloadBlob(draft.audio.blob, `${safeFilename(draft.title)}.webm`)}
                >
                  Export audio
                </Button>
              </div>
              <audio
                ref={audioRef}
                src={audioUrl}
                onPlay={() => setAudioPlaying(true)}
                onPause={() => setAudioPlaying(false)}
                onEnded={() => setAudioPlaying(false)}
                onTimeUpdate={(event) => setAudioTimeMs(event.currentTarget.currentTime * 1_000)}
              />
            </div>
          )}
              </>
            ) : null}

            {panelTab === "library" ? (
              <div className="space-y-3">
              <LessonSetupEditor setup={draft.setup} onChange={(setup) => updateMetadata({ setup })} />
              <div className="mt-2 grid grid-cols-2 gap-3">
                <Field label="Track">
                  <BuilderSelect
                    aria-label="Library track"
                    value={draft.track}
                    onChange={(nextValue) => updateMetadata({ track: nextValue })}
                    controlClassName="h-8 text-xs"
                    options={[
                      ...TUTORIAL_TRACKS.map((track) => ({ value: track.id, label: track.title })),
                      // A lesson from another host or an older list keeps its own track.
                      ...(TUTORIAL_TRACKS.some((track) => track.id === draft.track) ? [] : [{ value: draft.track, label: draft.track }]),
                    ]}
                  />
                </Field>
                <Field label="Level">
                  <BuilderSelect
                    aria-label="Level"
                    value={draft.level}
                    onChange={(nextValue) => updateMetadata({ level: nextValue as TutorialRecordingDraft["level"] })}
                    controlClassName="h-8 text-xs"
                    options={[{ value: "beginner", label: "Beginner" }, { value: "intermediate", label: "Intermediate" }]}
                  />
                </Field>
                <Field label="Estimated minutes">
                  <Input
                    aria-label="Estimated minutes"
                    type="number"
                    min={1}
                    max={60}
                    value={draft.estimatedMinutes}
                    onChange={(event) => updateMetadata({ estimatedMinutes: Math.max(1, Math.min(60, Number(event.target.value) || 1)) })}
                  />
                </Field>
                <label className="flex items-center gap-2 self-end pb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Checkbox aria-label="Listed in the library" checked={draft.listed} onChange={(event) => updateMetadata({ listed: event.target.checked })} />
                  Listed in the library
                </label>
                <Field label="Prerequisites (ids, comma-separated)">
                  <Input
                    aria-label="Prerequisites"
                    placeholder="interface-vocabulary, organize-with-sections"
                    value={draft.prerequisites.join(", ")}
                    onChange={(event) =>
                      updateMetadata({
                        prerequisites: event.target.value.split(",").map((value) => value.trim()).filter(Boolean)
                      })
                    }
                  />
                </Field>
                <Field label="Docs page (site path)">
                  <Input
                    aria-label="Docs page"
                    placeholder="/docs/features/building/…"
                    value={draft.docs ?? ""}
                    onChange={(event) => updateMetadata({ docs: event.target.value || undefined })}
                  />
                </Field>
                <Field label="Card placement">
                  <BuilderSelect
                    aria-label="Card placement"
                    value={draft.card.placement}
                    onChange={(nextValue) => updateMetadata({ card: { ...draft.card, placement: nextValue as TutorialRecordingDraft["card"]["placement"] } })}
                    controlClassName="h-8 text-xs"
                    options={CARD_PLACEMENTS}
                  />
                </Field>
                <Field label="Card size">
                  <BuilderSelect
                    aria-label="Card size"
                    value={draft.card.size}
                    onChange={(nextValue) => updateMetadata({ card: { ...draft.card, size: nextValue as TutorialCardSize } })}
                    controlClassName="h-8 text-xs"
                    options={CARD_SIZES}
                  />
                </Field>
                <label className="col-span-2 flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Checkbox aria-label="Card pointer arrow" checked={draft.card.pointer} onChange={(event) => updateMetadata({ card: { ...draft.card, pointer: event.target.checked } })} />
                  Draw a pointer from the card to the control
                </label>
              </div>
              {!prerequisiteTutorialsLoading && unknownPrerequisites.length > 0 ? (
                <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">
                  Unknown prerequisite id(s): {unknownPrerequisites.join(", ")}.
                </p>
              ) : null}
              </div>
            ) : null}

            {panelTab === "chapters" ? (
              <ChaptersEditor
              chapters={draft.chapters}
              stepCounts={new Map(draft.chapters.map((chapter) => [chapter.id, draft.steps.filter((step) => stepChapterId(draft, step) === chapter.id).length]))}
              onAdd={() => setDraft((current) => addDraftChapter(current))}
              onChange={(chapterId, patch) => setDraft((current) => updateDraftChapter(current, chapterId, patch))}
              onMove={(chapterId, direction) => setDraft((current) => moveDraftChapter(current, chapterId, direction))}
              onDelete={(chapterId) => setDraft((current) => deleteDraftChapter(current, chapterId))}
            />
            ) : null}

            {panelTab === "steps" ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Steps</h2>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" aria-pressed={expandAll} onClick={() => setExpandAll((value) => !value)}>
                      {expandAll ? "Focus one" : "Show all"}
                    </Button>
                    <Button size="sm" variant="ghost" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => insertAndFocus(null)}>
                      Add step
                    </Button>
                  </div>
                </div>
                {draft.steps.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500 dark:border-slate-600">
                    Start recording and interact with the fixture — narrating as you go, or silently with actions only. Semantic actions will become editable steps.
                  </p>
                ) : expandAll ? (
                  draft.steps.map((step, index) => (
                    <StepEditor
                      key={step.id}
                      step={step}
                      onCaptureScreenshot={() => captureStepScreenshot(step.id)}
                      onCaptureStep={() => captureSelectedScreenshots([step.id])}
                      expectedFingerprint={screenshotFingerprintForStep(draft, step.id)}
                      screenshotDisabled={status !== "idle" || preview !== null}
                      index={index}
                      count={draft.steps.length}
                      chapters={draft.chapters}
                      chapterId={stepChapterId(draft, step)}
                      onInsertAfter={() => insertAndFocus(step.id)}
                      onDuplicate={() => setDraft((current) => duplicateDraftStep(current, step.id))}
                      suggestion={suggestedCheckForStep(draft, step.id, environment.suggestions)}
                      liveView={liveView}
                      onGoToView={step.context && !preview && status === "idle" ? () => void goToStepView(step) : undefined}
                      anchorOnScreen={tutorialContextMatches(step.context, liveView) && (!step.anchor || fixtureAnchors.has(step.anchor))}
                      paths={hostManifest?.snapshotPaths ?? WORKSPACE_SNAPSHOT_PATHS}
                      picking={pickingStepId === step.id}
                      pickingFocus={focusPicker?.stepId === step.id}
                      onPickFocus={(request) => { setPickingStepId(null); setFocusPicker(request ? { ...request, stepId: step.id } : null); }}
                      onPick={() => {
                        setFocusPicker(null);
                        setPickingStepId((current) => (current === step.id ? null : step.id));
                        setMessage("Pick an anchor: hover the fixture and click the highlighted control. Escape cancels.");
                      }}
                      onChange={(patch) => setDraft((current) => updateDraftStep(current, step.id, patch))}
                      onMove={(direction) => setDraft((current) => moveDraftStep(current, step.id, direction))}
                      onSplit={() => setDraft((current) => splitDraftStep(current, step.id))}
                      onDelete={() => {
                        const neighbour = draft.steps[index + 1]?.id ?? draft.steps[index - 1]?.id ?? null;
                        setDraft((current) => deleteDraftStep(current, step.id));
                        setSelectedStepId(neighbour);
                      }}
                    />
                  ))
                ) : (
                  <>
                    <StepRail
                      draft={draft}
                      selectedStepId={selectedStep?.id ?? null}
                      fixtureAnchors={fixtureAnchors}
                      anchorRects={anchorRects}
                      onSelect={focusStep}
                      onReorder={(stepId, toIndex) => setDraft((current) => moveDraftStepTo(current, stepId, toIndex))}
                    />
                    {selectedStep ? (
                      <div className="space-y-2" data-testid="focused-step">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={selectedIndex <= 0}
                            onClick={() => focusStep(draft.steps[selectedIndex - 1].id)}
                          >
                            ← Previous
                          </Button>
                          <span>
                            Step {selectedIndex + 1} of {draft.steps.length}
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={selectedIndex >= draft.steps.length - 1}
                            onClick={() => focusStep(draft.steps[selectedIndex + 1].id)}
                          >
                            Next →
                          </Button>
                        </div>
                        {(() => {
                          const step = selectedStep;
                          const index = selectedIndex;
                          return (
                            <StepEditor
                              key={step.id}
                              step={step}
                              onCaptureScreenshot={() => captureStepScreenshot(step.id)}
                              onCaptureStep={() => captureSelectedScreenshots([step.id])}
                              expectedFingerprint={screenshotFingerprintForStep(draft, step.id)}
                              screenshotDisabled={status !== "idle" || preview !== null}
                              index={index}
                              count={draft.steps.length}
                              chapters={draft.chapters}
                              chapterId={stepChapterId(draft, step)}
                              onInsertAfter={() => insertAndFocus(step.id)}
                      onDuplicate={() => setDraft((current) => duplicateDraftStep(current, step.id))}
                              suggestion={suggestedCheckForStep(draft, step.id, environment.suggestions)}
                              liveView={liveView}
                      onGoToView={step.context && !preview && status === "idle" ? () => void goToStepView(step) : undefined}
                      anchorOnScreen={tutorialContextMatches(step.context, liveView) && (!step.anchor || fixtureAnchors.has(step.anchor))}
                              paths={hostManifest?.snapshotPaths ?? WORKSPACE_SNAPSHOT_PATHS}
                              picking={pickingStepId === step.id}
                      pickingFocus={focusPicker?.stepId === step.id}
                      onPickFocus={(request) => { setPickingStepId(null); setFocusPicker(request ? { ...request, stepId: step.id } : null); }}
                              onPick={() => {
                                setFocusPicker(null);
                        setPickingStepId((current) => (current === step.id ? null : step.id));
                                setMessage("Pick an anchor: hover the fixture and click the highlighted control. Escape cancels.");
                              }}
                              onChange={(patch) => setDraft((current) => updateDraftStep(current, step.id, patch))}
                              onMove={(direction) => setDraft((current) => moveDraftStep(current, step.id, direction))}
                              onSplit={() => setDraft((current) => splitDraftStep(current, step.id))}
                              onDelete={() => {
                                const neighbour = draft.steps[index + 1]?.id ?? draft.steps[index - 1]?.id ?? null;
                                setDraft((current) => deleteDraftStep(current, step.id));
                                setSelectedStepId(neighbour);
                              }}
                            />
                          );
                        })()}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    </section>
  );
}
