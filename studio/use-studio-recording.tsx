import { nextTutorialHighlightId } from "../core/highlight";
import { tutorialContextMatches } from "../core/view-context";
import { LayoutGrid, Plus } from "lucide-react";
import { type ChangeEvent, useCallback, useEffect, useMemo } from "react";
import { captureTutorialInterface } from "../recording/capture-interface";
import { captureMissingTutorialScreenshots } from "../recording/capture-all";
import { screenshotIsStale, stampTutorialScreenshot } from "../core/screenshot";
import { findTutorialAnchor, resolveRingElement, visibleBoxOf, waitForTutorialAnchor } from "../player/anchor";
import { screenshotFingerprintForStep, screenshotSelectionReplayDraft } from "./screenshot-review";
import type { ContextMenuItem } from "../ui/context-menu";
import { buildTutorialLaunchUrl, type TutorialManifest } from "../core/schema";
import { writeTutorialNarrationMode, type TutorialNarrationMode } from "../recording/narration-mode";
import {
  mergeCaptureIntoDraft,
  buildTutorialAiEditingPrompt,
  clearDraftRecording,
  deserializeTutorialRecordingDraft,
  insertDraftOutline,
  insertDraftStep,
  normalizeTutorialRecordingDraft,
  serializeTutorialRecordingDraft,
  tutorialManifestToRecordingDraft,
  tutorialRecordingDraftToManifest,
  updateDraftStep,
  type TutorialDraftSummary,
  type TutorialRecordingStep,
  type TutorialRecordingDraft,
  type TutorialRecordingPlacement,
} from "../recording";
import type { OutlineStep } from "../shared/outline";
import { clearStageOverlay, syncStageOverlay } from "./stage-overlay";
import type { AnchorRect } from "./step-rail";
import { createBlankStudioDraft, STUDIO_VERSION_PREFIX, studioHref } from "./studio-drafts";
import { createLatestStepNavigation } from "./step-navigation";
import { tutorialSeekEntries } from "../core/stage-seek";
import { useEnvironmentTutorial, useEnvironmentTutorials } from "./environment";
import { useStudioDraft, STAGE_ZOOM_LEVELS } from "./use-studio-draft";
import type { StageZoom } from "./tutorial-studio";

const VERSION_PREFIX = STUDIO_VERSION_PREFIX;
const VERSIONS_KEPT = 20;
const VERSION_INTERVAL_MS = 5 * 60_000;
const AUTOSAVE_DELAY_MS = 800;

function versionIdFor(draftId: string, at: number): string {
  return `${VERSION_PREFIX}${draftId}:${at}`;
}
function versionsOf(entries: TutorialDraftSummary[], draftId: string): TutorialDraftSummary[] {
  const prefix = `${VERSION_PREFIX}${draftId}:`;
  return entries.filter((entry) => entry.id.startsWith(prefix)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** True while typing in a field, when shortcuts must stay out of the way. */
function isEditingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.closest !== "function") return false;
  const tag = element.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || element.isContentEditable || Boolean(element.closest('[role="listbox"], [role="menu"], [role="dialog"]'));
}

/** Where a toolbar menu opens: just under the button that asked for it. */
export function menuAnchor(element: HTMLElement): { x: number; y: number } {
  const rect = element.getBoundingClientRect();
  return { x: rect.left, y: rect.bottom + 4 };
}

export function formatZoom(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}

export function useStudioRecording(authoringModel: ReturnType<typeof useStudioDraft>) {
  const {
    iframeRef, setFixtureAnchors, setAnchorRects, focusPicker, setDraft, tutorialViewContext,
    liveViewRef, setFocusPicker, setMessage, pickingStepId, setPickingStepId, draft, selectedStepId,
    status, preview, environment, stageOfLaunch, selectedStepView, iframeControllerRef,
    stepNavigationRef, pendingStepViewRef, connectedFrameRef, setStatus, seekedRef, liveView,
    setSelectedStepId, setPanelTab, setExpandAll, followStepView, audioRef, overlay, stageFrameKey,
    latestDraftRef, store, lastVersionAtRef, narrationMode, recorderRef, setNarrationMode,
    recordingPlacementRef, setSaveState, screenshotCaptureRef, resolveAppPath, saveState, redo, undo,
    setPanelHidden, panelHidden, setVersions, setVersionMenu, isCihTutorialId, setPreview, pastRef,
    futureRef, setHistorySize, readTutorialStageSetting, getHostEmulatorManifest, stage,
    writeTutorialStageSetting, launchForStage, setPendingStage, setStoredZoom, windowSize,
    setStageEpoch, fitZoom, zoom, setSavedDrafts, setOpenMenu, savedDrafts, BUILT_IN_TUTORIALS,
  } = authoringModel;
  const { domPolicy } = environment;

  // Anchor validation is soft: it reports what the fixture shows *right now*,
  // and an anchor may legitimately live on a surface that is not open.
  useEffect(() => {
    const read = () => {
      const doc = iframeRef.current?.contentDocument;
      // A navigating stage briefly exposes a document with no root element.
      if (!doc?.documentElement) return;
      const ids = new Set<string>();
      const rects = new Map<string, AnchorRect>();
      const width = Math.max(1, doc.documentElement.clientWidth);
      const height = Math.max(1, doc.documentElement.clientHeight);
      doc.querySelectorAll("[data-tutorial-id]").forEach((element) => {
        const id = element.getAttribute("data-tutorial-id");
        if (!id) return;
        ids.add(id);
        const rect = element.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          rects.set(id, {
            x: Math.min(1, Math.max(0, rect.left / width)),
            y: Math.min(1, Math.max(0, rect.top / height)),
            w: Math.min(1, rect.width / width),
            h: Math.min(1, rect.height / height),
          });
        }
      });
      setFixtureAnchors((previous) => {
        if (previous.size === ids.size && [...ids].every((id) => previous.has(id))) return previous;
        return ids;
      });
      setAnchorRects((previous) => {
        if (previous.size === rects.size && [...rects].every(([id, rect]) => {
          const old = previous.get(id);
          return old && Math.abs(old.x - rect.x) < 0.01 && Math.abs(old.y - rect.y) < 0.01 && Math.abs(old.w - rect.w) < 0.01 && Math.abs(old.h - rect.h) < 0.01;
        })) return previous;
        return rects;
      });
    };
    read();
    const timer = window.setInterval(read, 1_000);
    return () => window.clearInterval(timer);
  }, [iframeRef, setAnchorRects, setFixtureAnchors]);

  // Focus selection stays active across clicks/drags, so a step can explain several areas.
  useEffect(() => {
    if (!focusPicker) return;
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    const preview = doc.createElement("div");
    preview.style.cssText = "position:fixed;pointer-events:none;background:rgba(250,204,21,.4);border:1px solid #ca8a04;z-index:2147483001;display:none;";
    doc.body.append(preview);
    let start: { x: number; y: number } | null = null;
    const reference = () => focusPicker.anchor ? findTutorialAnchor(doc, focusPicker.anchor, domPolicy) : null;
    const point = (event: MouseEvent, rect: DOMRect) => ({ x: Math.max(0, Math.min(1, (event.clientX - rect.x) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.y) / rect.height)) });
    const append = (target: import("../core/schema").TutorialFocusHighlight["target"], toggle = false) => {
      setDraft((current) => {
        const step = current.steps.find((item) => item.id === focusPicker.stepId);
        if (!step) return current;
        const existing = step.highlights ?? [];
        const duplicate = toggle ? existing.findIndex((item) => item.target.kind === "element" && item.target.anchor === target.anchor) : -1;
        const highlights = duplicate >= 0 ? existing.filter((_, i) => i !== duplicate) : existing.length >= 32 ? existing : [...existing,
          { id: nextTutorialHighlightId(existing), target, style: "box" as const, arrowFrom: "left" as const }];
        return updateDraftStep(current, focusPicker.stepId, { highlights: highlights.length ? highlights : undefined, context: tutorialViewContext(liveViewRef.current) });
      });
    };
    const click = (event: MouseEvent) => {
      event.preventDefault(); event.stopPropagation();
      if (focusPicker.kind !== "element") return;
      const el = (event.target as HTMLElement)?.closest?.("[data-tutorial-id]");
      const anchor = el?.getAttribute("data-tutorial-id"); if (anchor) append({ kind: "element", anchor }, true);
    };
    const down = (event: MouseEvent) => {
      event.preventDefault(); event.stopPropagation();
      if (focusPicker.kind !== "area") return;
      const area = reference(), rect = area?.getBoundingClientRect();
      if (!rect || rect.width < 1 || rect.height < 1 || event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return;
      start = point(event, rect);
    };
    const move = (event: MouseEvent) => {
      if (!start) return;
      const rect = reference()?.getBoundingClientRect(); if (!rect) return;
      const end = point(event, rect);
      Object.assign(preview.style, { display: "block", left: `${rect.x + Math.min(start.x, end.x) * rect.width}px`, top: `${rect.y + Math.min(start.y, end.y) * rect.height}px`, width: `${Math.abs(start.x - end.x) * rect.width}px`, height: `${Math.abs(start.y - end.y) * rect.height}px` });
    };
    const up = (event: MouseEvent) => {
      event.preventDefault(); event.stopPropagation();
      if (!start) return;
      const rect = reference()?.getBoundingClientRect();
      if (rect && focusPicker.anchor) {
        const end = point(event, rect), width = Math.abs(start.x - end.x), height = Math.abs(start.y - end.y);
        if (width * rect.width >= 3 && height * rect.height >= 3) append({ kind: "area", anchor: focusPicker.anchor, rect: { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width, height } });
      }
      start = null; preview.style.display = "none";
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); setFocusPicker(null); } };
    doc.addEventListener("click", click, true); doc.addEventListener("mousedown", down, true); doc.addEventListener("mousemove", move, true); doc.addEventListener("mouseup", up, true);
    doc.addEventListener("pointerdown", down, true); doc.addEventListener("pointermove", move, true); doc.addEventListener("pointerup", up, true);
    doc.addEventListener("keydown", key, true); window.addEventListener("keydown", key);
    setMessage(focusPicker.kind === "element" ? "Select several highlighted controls. Click again to remove one. Select Done or press Escape when finished." : `Drag several focus rectangles inside “${focusPicker.anchor}”. Select Done or press Escape when finished.`);
    return () => { preview.remove(); doc.removeEventListener("pointerdown", down, true); doc.removeEventListener("pointermove", move, true); doc.removeEventListener("pointerup", up, true); doc.removeEventListener("click", click, true); doc.removeEventListener("mousedown", down, true); doc.removeEventListener("mousemove", move, true); doc.removeEventListener("mouseup", up, true); doc.removeEventListener("keydown", key, true); window.removeEventListener("keydown", key); };
  }, [focusPicker, domPolicy, iframeRef, liveViewRef, setDraft, setFocusPicker, setMessage, tutorialViewContext]);

  // Click-to-pick: while a step is picking, the next click in the fixture is
  // captured (never delivered to the app) and resolved to the nearest
  // data-tutorial-id ancestor. Escape cancels.
  useEffect(() => {
    if (!pickingStepId) return;
    const doc = iframeRef.current?.contentDocument;
    if (!doc) {
      setPickingStepId(null);
      return;
    }
    let hovered: HTMLElement | null = null;
    // Duck-typed on purpose: the event target belongs to the iframe's realm,
    // where `instanceof Element` against this document's Element is false.
    const anchorOf = (target: EventTarget | null): HTMLElement | null => {
      const element = target as { closest?: (selector: string) => HTMLElement | null } | null;
      return typeof element?.closest === "function"
        ? element.closest("[data-tutorial-id]")
        : null;
    };
    const clearHover = () => {
      hovered?.style.removeProperty("outline");
      hovered?.style.removeProperty("outline-offset");
      hovered = null;
    };
    const onMove = (event: MouseEvent) => {
      const next = anchorOf(event.target);
      if (next === hovered) return;
      clearHover();
      hovered = next;
      if (hovered) {
        hovered.style.outline = "2px solid var(--tourkit-accent, #2563eb)";
        hovered.style.outlineOffset = "2px";
      }
    };
    const onClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const picked = anchorOf(event.target);
      clearHover();
      setPickingStepId(null);
      if (!picked) {
        setMessage("That element has no data-tutorial-id anchor — pick a control that highlights as you hover.");
        return;
      }
      const id = picked.getAttribute("data-tutorial-id")!;
      setDraft((current) => updateDraftStep(current, pickingStepId, { anchor: id, context: tutorialViewContext(liveViewRef.current) }));
      setMessage(`Anchor set to “${id}”.`);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      clearHover();
      setPickingStepId(null);
      setMessage("Anchor picking cancelled.");
    };
    doc.addEventListener("mousemove", onMove, true);
    doc.addEventListener("click", onClick, true);
    doc.addEventListener("keydown", onKey, true);
    window.addEventListener("keydown", onKey);
    return () => {
      clearHover();
      doc.removeEventListener("mousemove", onMove, true);
      doc.removeEventListener("click", onClick, true);
      doc.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [iframeRef, liveViewRef, pickingStepId, setDraft, setMessage, setPickingStepId, tutorialViewContext]);

  const selectedIndex = Math.max(0, draft.steps.findIndex((step) => step.id === selectedStepId));
  const selectedStep = draft.steps[selectedIndex] ?? null;

  const navigateToStepView = useCallback((step: TutorialRecordingStep) => {
    if ((status !== "idle" && status !== "navigating") || preview || pickingStepId || focusPicker) return;
    const index = draft.steps.findIndex((entry) => entry.id === step.id);
    // A host stage is a throwaway fixture, so any step is reachable by
    // replaying the ones before it — including the dialogs, drafts and browser
    // tabs earlier steps opened, which navigation alone cannot reopen. The
    // replay leaves the stage where the step starts, so only the step's own
    // recorded view applies, not the destination its navigation leads to.
    const seek = environment.canSeek(stageOfLaunch(draft.launch)) ? tutorialSeekEntries(draft.steps, index) : null;
    const context = seek ? step.context : selectedStepView(step, draft.steps.slice(0, Math.max(0, index)));
    const controller = iframeControllerRef.current;
    // An Any-view command has no destination. Do not replay it or finish a prior seek.
    if (!context && !seek) {
      stepNavigationRef.current?.cancel();
      pendingStepViewRef.current = null;
      return;
    }
    if (!controller || connectedFrameRef.current !== iframeRef.current || !Object.keys(liveViewRef.current).length) {
      pendingStepViewRef.current = { stepId: step.id, draftId: draft.id };
      setMessage(`Waiting for the stage to open ${context?.label ?? `step ${index + 1}`}…`);
      return;
    }
    pendingStepViewRef.current = null;
    if (!stepNavigationRef.current) stepNavigationRef.current = createLatestStepNavigation(
      (busy) => setStatus((current) => busy ? "navigating" : current === "navigating" ? "idle" : current),
    );
    stepNavigationRef.current.request(async (signal, isCurrent) => {
      try {
        const seekKey = seek && JSON.stringify(seek);
        const seeked = seekedRef.current;
        if (seek && !(seeked?.frame === iframeRef.current && seeked.key === seekKey && seeked.view === JSON.stringify(liveViewRef.current))) {
          setMessage(seek.length ? `Replaying steps 1–${index} to reach “${step.title}”…` : "Resetting the stage to its starting screen…");
          seekedRef.current = null;
          await controller.seek(seek);
          if (!isCurrent() || signal.aborted || controller !== iframeControllerRef.current) return;
          seekedRef.current = { frame: iframeRef.current, key: seekKey!, view: JSON.stringify(liveViewRef.current) };
        }
        if (context && !tutorialContextMatches(context, liveViewRef.current)) {
          setMessage(`Opening ${context.label}…`);
          await controller.restoreView(context);
        }
        if (!isCurrent() || signal.aborted || controller !== iframeControllerRef.current) return;
        const id = step.target ?? step.anchor;
        const doc = iframeRef.current?.contentDocument;
        if (id && doc) {
          const anchor = await waitForTutorialAnchor(doc, id, { timeoutMs: Math.min(step.anchorWaitMs ?? 5_000, 10_000), signal, domPolicy });
          if (!isCurrent() || !tutorialContextMatches(context, liveViewRef.current)) return;
          visibleBoxOf(anchor).scrollIntoView({ block: "center", inline: "center", behavior: "auto" });
        }
        if (isCurrent()) setMessage(context ? `Opened ${context.label} for “${step.title}”.` : `The stage is at step ${index + 1}, “${step.title}”.`);
      } catch (error) {
        if (isCurrent() && !signal.aborted) setMessage(error instanceof Error ? error.message : "Unable to open this step’s view.");
      }
    });
  }, [status, preview, pickingStepId, focusPicker, draft.steps, draft.launch, draft.id, environment, domPolicy, stageOfLaunch, selectedStepView, iframeControllerRef, connectedFrameRef, iframeRef, liveViewRef, pendingStepViewRef, stepNavigationRef, setMessage, setStatus, seekedRef]);

  // A timeline can be selected before the newly imported fixture has hydrated.
  // Keep that intent until the new frame reports its first structural snapshot.
  useEffect(() => {
    const pending = pendingStepViewRef.current;
    if (!pending) return;
    if (pending.draftId !== draft.id) { pendingStepViewRef.current = null; return; }
    if (status !== "idle" || preview || !Object.keys(liveView).length || connectedFrameRef.current !== iframeRef.current) return;
    const step = draft.steps.find((entry) => entry.id === pending.stepId);
    pendingStepViewRef.current = null;
    if (step) navigateToStepView(step);
  }, [liveView, draft.id, draft.steps, status, preview, navigateToStepView, pendingStepViewRef, connectedFrameRef, iframeRef]);

  useEffect(() => {
    if (preview || pickingStepId || focusPicker || (status !== "idle" && status !== "navigating")) {
      pendingStepViewRef.current = null;
      stepNavigationRef.current?.cancel();
    }
  }, [preview, pickingStepId, focusPicker, status, pendingStepViewRef, stepNavigationRef]);

  useEffect(() => { stepNavigationRef.current?.cancel(); pendingStepViewRef.current = null; }, [draft.id, pendingStepViewRef, stepNavigationRef]);

  /** Focus a step everywhere at once: panel, rail, timeline, stage, narration. */
  const focusStep = useCallback(
    (stepId: string) => {
      setSelectedStepId(stepId);
      setPanelTab("steps");
      setExpandAll(false);
      const step = draft.steps.find((entry) => entry.id === stepId);
      if (step && followStepView) navigateToStepView(step);
      const audio = audioRef.current;
      if (step?.narration && audio && draft.audio) audio.currentTime = step.narration.startMs / 1_000;
      window.requestAnimationFrame(() => {
        document.querySelector(`[data-rail-step="${CSS.escape(stepId)}"]`)?.scrollIntoView({ block: "nearest" });
      });
    },
    [audioRef, draft.audio, draft.steps, followStepView, navigateToStepView, setExpandAll, setPanelTab, setSelectedStepId]
  );

  // Focusing a step scrolls its control into view on the stage.
  useEffect(() => {
    const id = selectedStep?.target ?? selectedStep?.anchor;
    if (!id || !tutorialContextMatches(selectedStep?.context, liveView)) return;
    let doc: Document | null = null;
    try {
      doc = iframeRef.current?.contentDocument ?? null;
    } catch {
      return;
    }
    if (doc) findTutorialAnchor(doc, id, domPolicy)?.scrollIntoView({ block: "center", inline: "center", behavior: "auto" });
  }, [selectedStep?.id, selectedStep?.anchor, selectedStep?.target, selectedStep?.context, liveView, domPolicy, iframeRef]);

  // The stage overlay: markers on every step's control, a ring on the focused
  // one, optionally its card and arrow. Redrawn on every change and on a short
  // interval so it follows the fixture's own scrolling and re-layouts.
  useEffect(() => {
    const overlaySteps = draft.steps.map((step, index) => ({
      index,
      title: step.title,
      body: step.instruction,
      anchorId: step.anchor,
      targetId: step.target,
      highlights: step.highlights,
      focused: step.id === selectedStep?.id,
      pointer: step.card?.pointer ?? draft.card.pointer,
    }));
    const frame = iframeRef.current;
    if (preview) {
      clearStageOverlay(frame);
      return;
    }
    const sync = () => syncStageOverlay(frame, overlaySteps.filter((entry) => tutorialContextMatches(draft.steps[entry.index]?.context, liveViewRef.current)), overlay, domPolicy);
    sync();
    const timer = window.setInterval(sync, 300);
    return () => {
      window.clearInterval(timer);
      clearStageOverlay(frame);
    };
  }, [draft.steps, draft.card.pointer, selectedStep?.id, overlay, preview, stageFrameKey, domPolicy, iframeRef, liveViewRef]);

  const insertAndFocus = (afterStepId: string | null, outline?: readonly OutlineStep[]) => {
    // Create the id once in the event handler. React may evaluate an updater
    // more than once; generating ids and scheduling focus there can select a
    // discarded step, leaving the panel on its first step.
    const current = latestDraftRef.current;
    const next = outline ? insertDraftOutline(current, outline, afterStepId) : insertDraftStep(current, afterStepId);
    const known = new Set(current.steps.map((step) => step.id));
    const added = next.steps.find((step) => !known.has(step.id));
    setDraft(next);
    if (added) focusStep(added.id);
  };

  const goToStepView = navigateToStepView;

  /** Keeps a snapshot of the draft in the store and prunes the oldest beyond the cap. */
  const saveVersion = async (snapshot: TutorialRecordingDraft) => {
    if (!snapshot.steps.length) return;
    const at = Date.now();
    await store.put({ ...snapshot, id: versionIdFor(snapshot.id, at) });
    lastVersionAtRef.current = at;
    const stale = versionsOf(await store.list(), snapshot.id).slice(VERSIONS_KEPT);
    await Promise.all(stale.map((entry) => store.delete(entry.id)));
  };

  const beginRecording = async (mode: TutorialNarrationMode = narrationMode, placement: TutorialRecordingPlacement = draft.steps.length ? "append" : "replace") => {
    const recorder = recorderRef.current;
    if (!recorder || status !== "idle" || preview) return;
    const segment = placement !== "replace";
    const effectiveMode = segment ? "actions-only" : mode;
    if (!segment && mode !== narrationMode) {
      writeTutorialNarrationMode(mode);
      setNarrationMode(mode);
    }
    const withVoice = effectiveMode === "voice";
    recordingPlacementRef.current = placement;
    setStatus("starting");
    setMessage(withVoice ? "Requesting microphone permission…" : "Starting an actions-only recording…");
    try {
      if (draft.steps.length) await saveVersion(draft);
      await recorder.start({ microphone: withVoice });
      setStatus("recording");
      setMessage(
        withVoice
          ? "Recording voice and semantic actions. Use synthetic data only."
          : segment ? "Recording new actions only. Existing steps and narration are kept; arrange the stage where this segment begins."
          : "Recording semantic actions only; write each step's card text afterwards. Use synthetic data only."
      );
    } catch (error) {
      setStatus("idle");
      setMessage(error instanceof Error ? error.message : "Recording could not start.");
    }
  };

  const toggleRecordingPause = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    try {
      if (recorder.status === "paused") {
        recorder.resume();
        setStatus("recording");
        setMessage(recorder.excludedPausedActionCount
          ? "Recording resumed. Stage changes made while paused are excluded. Later steps may depend on them; restore the previous state or record the required setup, then preview from the starting fixture."
          : "Recording resumed. Paused time and audio are excluded.");
      } else {
        recorder.pause();
        setStatus("paused");
        setMessage("Recording paused. Actions and audio are excluded. Resume from the same stage state so later steps remain replayable.");
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Recording could not be paused."); }
  };

  const endRecording = async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    setStatus("stopping");
    try {
      const capture = await recorder.stop();
      const current = latestDraftRef.current;
      const next = mergeCaptureIntoDraft(current, capture, recordingPlacementRef.current, new Date(), environment.suggestions);
      setDraft(next);
      const previousIds = new Set(current.steps.map((step) => step.id));
      setSelectedStepId(next.steps.find((step) => !previousIds.has(step.id))?.id ?? next.steps[0]?.id ?? null);
      await store.put(next);
      await saveVersion(next);
      setSaveState({ status: "saved", at: Date.now() });
      setMessage(
        capture.warnings.length
          ? `Recorded ${capture.actions.length} actions. ${capture.warnings.join(" ")}`
          : `Recorded ${capture.actions.length} semantic actions and saved the draft locally.`
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Recording could not be stopped.");
    } finally {
      setStatus("idle");
    }
  };

  const saveDraft = async () => {
    setSaveState({ status: "saving" });
    try {
      await store.put(draft);
      await saveVersion(draft);
      setSaveState({ status: "saved", at: Date.now() });
      setMessage("Draft saved locally, including its audio Blob, and a version kept.");
    } catch (error) {
      setSaveState({ status: "error" });
      setMessage(error instanceof Error ? error.message : "The draft could not be saved.");
    }
  };

  const exportDraft = async () => {
    const serialized = await serializeTutorialRecordingDraft(draft);
    downloadText(serialized, `${safeFilename(draft.title)}.tutorial-draft.json`);
    setMessage("Portable tutorial draft exported with embedded audio.");
  };

  const captureStepScreenshot = async (stepId: string) => {
    const frame = iframeRef.current;
    const step = draft.steps.find((entry) => entry.id === stepId);
    if (!frame || !step) throw new Error("Open a tutorial step and wait for its interface to load.");
    if (!tutorialContextMatches(step.context, liveViewRef.current)) {
      throw new Error(`This step belongs to ${step.context?.label}. Use “Go to step’s view” or “Capture this step” first.`);
    }
    const tutorialId = draft.id;
    const fingerprint = screenshotFingerprintForStep(draft, stepId);
    const screenshot = stampTutorialScreenshot(await (environment.captureRuntime?.captureInterface ?? captureTutorialInterface)(frame, `Interface for ${step.title}`.slice(0, 500)), {
      engine: "dom", capturedAt: new Date().toISOString(), stepFingerprint: fingerprint,
    });
    setDraft((current) => current.id === tutorialId ? updateDraftStep(current, stepId, { screenshot }) : current);
    setMessage("Interface screenshot saved with the step. Review it before exporting.");
  };

  const captureSelectedScreenshots = async (stepIds: string[]) => {
    if (status !== "idle" || preview || screenshotCaptureRef.current) return;
    const original = draft;
    const replay = screenshotSelectionReplayDraft(original, stepIds);
    const controller = new AbortController();
    screenshotCaptureRef.current = controller;
    setStatus("capturing");
    try {
      await captureMissingTutorialScreenshots({ draft: replay }, {
        ...environment.captureRuntime, draftStore: store,
        signal: controller.signal, onProgress: setMessage, framing: "step",
        drawOverlay: (frame, step) => syncStageOverlay(frame, [{ ...step, focused: true, pointer: false }], { highlight: true, markers: false, card: false }, domPolicy),
        focus: (doc, step) => {
          const anchor = step.anchorId ? findTutorialAnchor(doc, step.anchorId, domPolicy) : null;
          const target = step.targetId ? findTutorialAnchor(doc, step.targetId, domPolicy) : null;
          const base = target ?? anchor;
          return base ? [visibleBoxOf(base), resolveRingElement(anchor ?? base, step.targetId, domPolicy)] : [];
        },
        onScreenshot: (stepId, image) => {
          const screenshot = stampTutorialScreenshot(image, { engine: "dom", capturedAt: new Date().toISOString(),
            stepFingerprint: screenshotFingerprintForStep(original, stepId) });
          setDraft((current) => current.id === original.id ? updateDraftStep(current, stepId, { screenshot }) : current);
        },
      });
      setMessage(`Captured ${stepIds.length} ${stepIds.length === 1 ? "step" : "steps"} by replaying in a separate fixture. Review the images; the live stage was kept.`);
    } finally { screenshotCaptureRef.current = null; setStatus("idle"); }
  };

  const captureAndReport = async (stepIds: string[]) => {
    try { await captureSelectedScreenshots(stepIds); }
    catch (error) { setMessage(error instanceof Error ? error.message : "The screenshot could not be captured."); }
  };
  const screenshotRows = draft.steps.map((step) => ({ step, fingerprint: screenshotFingerprintForStep(draft, step.id),
    stale: step.screenshot ? screenshotIsStale(step.screenshot, screenshotFingerprintForStep(draft, step.id)) : false }));
  const staleScreenshotIds = screenshotRows.filter((row) => row.stale && row.step.screenshotMode !== "none" && row.step.action).map((row) => row.step.id);
  const missingScreenshotIds = screenshotRows.filter((row) => !row.step.screenshot && row.step.screenshotMode !== "none" && row.step.action).map((row) => row.step.id);

  const exportManifest = () => {
    try {
      const manifest = tutorialRecordingDraftToManifest(draft, {
        narrationAsset: draft.audio ? `${safeFilename(draft.title)}.webm` : undefined
      });
      downloadText(JSON.stringify(manifest, null, 2), `${safeFilename(draft.title)}.tutorial.json`);
      setMessage("Validated player manifest exported. Export the narration audio separately for publishing.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The manifest is not valid yet.");
    }
  };

  /**
   * Runs the saved draft in the real workspace, exactly as a learner would see
   * it, without hand-pasting the manifest anywhere. The workspace resolves
   * tutorial=draft:<id> from the same local draft store.
   */
  const previewDraft = async () => {
    try {
      tutorialRecordingDraftToManifest(draft); // Validate before launching.
      await store.put(draft);
      // The recording frame runs with tutorialAuthor=1, which the stage
      // treats as "report, do not play"; a preview must launch without it.
      const { tutorialAuthor: _authoring, ...hash } = draft.launch.hash;
      const launch = buildTutorialLaunchUrl({ ...draft.launch, hash });
      const url = `${resolveAppPath("/")}${launch.replace(/^\//, "")}&tutorial=draft:${encodeURIComponent(draft.id)}&tutorialRun=${Date.now()}`;
      window.open(url, "_blank", "noopener");
      setMessage("Draft saved and opened in the workspace as a live tutorial.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The draft is not a valid tutorial yet.");
    }
  };

  const copyAiEditingPrompt = async () => {
    const prompt = (environment.buildAiEditingPrompt ?? buildTutorialAiEditingPrompt)(draft);
    try {
      await copyText(prompt);
      setMessage(
        draft.audio
          ? "AI editing prompt copied. Export and attach the narration audio when you choose an AI tool."
          : "AI editing prompt copied. It requests canonical manifest JSON only."
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The AI editing prompt could not be copied.");
    }
  };

  const importDraft = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const imported = await deserializeTutorialRecordingDraft(await file.text());
      setDraft(imported);
      await store.put(imported);
      setMessage(`Imported “${imported.title}”.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "That tutorial draft is invalid.");
    }
  };

  // Declared after the recording and versioning handlers they call.
  // Autosave: every change lands in the local store after a short pause, and
  // a version snapshot is kept at most every few minutes (pruned to the
  // newest VERSIONS_KEPT). Save draft still saves at once and snapshots.
  useEffect(() => {
    if (saveState.status !== "dirty") return;
    const timer = window.setTimeout(async () => {
      setSaveState({ status: "saving" });
      try {
        await store.put(draft);
        if (Date.now() - lastVersionAtRef.current > VERSION_INTERVAL_MS) await saveVersion(draft);
        setSaveState({ status: "saved", at: Date.now() });
      } catch {
        setSaveState({ status: "error" });
      }
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the draft turns dirty; the draft itself is read at fire time
  }, [saveState.status, draft.updatedAt]);

  // Leaving with an edit the autosave has not written yet asks first.
  useEffect(() => {
    if (saveState.status !== "dirty" && saveState.status !== "saving") return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [saveState.status]);

  // Keyboard: J/K move between steps, R records or stops, ⌘Z / ⇧⌘Z undo and
  // redo, ⌘\ hides or shows the panel (Ctrl on other platforms). Never while
  // typing in a field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditingTarget(event.target)) return;
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
        return;
      }
      if (meta && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (meta && event.key === "\\") {
        event.preventDefault();
        setPanelHidden(!panelHidden);
        return;
      }
      if (meta || event.altKey) return;
      if (event.key === "j" || event.key === "k") {
        if (!draft.steps.length) return;
        event.preventDefault();
        const next = Math.max(0, Math.min(draft.steps.length - 1, selectedIndex + (event.key === "j" ? 1 : -1)));
        focusStep(draft.steps[next].id);
      } else if (event.key === "r") {
        event.preventDefault();
        if (status === "recording" || status === "paused") void endRecording();
        else if (status === "idle" && !preview) void beginRecording();
      } else if (event.key === "Escape" && (status === "recording" || status === "paused")) {
        event.preventDefault();
        void endRecording();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const showVersionMenu = async (element: HTMLElement) => {
    try {
      setVersions(versionsOf(await store.list(), draft.id));
    } catch {
      setVersions([]);
    }
    setVersionMenu(menuAnchor(element));
  };

  const restoreVersion = async (versionId: string) => {
    const saved = await store.get(versionId);
    if (!saved) {
      setMessage("That version is gone.");
      return;
    }
    await saveVersion(draft);
    setDraft(normalizeTutorialRecordingDraft({ ...saved, id: draft.id }));
    setMessage(`Restored the version from ${new Date(saved.updatedAt).toLocaleString()}.`);
  };

  // A draft whose id matches a built-in is the shipped tutorial; say whether
  // it still exports to exactly what shipped.
  const { tutorial: shipped } = useEnvironmentTutorial(draft.id);
  // A prerequisite naming a CIH lesson is checked once those lessons load.
  const { tutorials: prerequisiteTutorials, loading: prerequisiteTutorialsLoading } = useEnvironmentTutorials(draft.prerequisites.some(isCihTutorialId));
  const unknownPrerequisites = draft.prerequisites.filter((id) => !prerequisiteTutorials.some((tutorial) => tutorial.id === id));
  const shippedState = useMemo(() => {
    if (!shipped) return null;
    try {
      return JSON.stringify(tutorialRecordingDraftToManifest(draft)) === JSON.stringify(shipped) ? "unchanged" : "modified";
    } catch {
      return "invalid";
    }
  }, [draft, shipped]);

  /**
   * Swaps the editor to another tutorial. The current draft is saved first so
   * nothing is lost; the incoming one is saved too so "Preview in workspace"
   * can resolve it as draft:<id>.
   */
  const switchTo = async (next: TutorialRecordingDraft, note: string) => {
    if (status !== "idle") return;
    try {
      setPreview(null);
      await store.put(draft);
      await saveVersion(draft);
      pastRef.current = [];
      futureRef.current = [];
      setHistorySize({ past: 0, future: 0 });
      setDraft(next);
      await store.put(next);
      setMessage(note);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The tutorial could not be opened.");
    }
  };

  const openBuiltIn = (manifest: TutorialManifest) =>
    switchTo(
      tutorialManifestToRecordingDraft(manifest),
      `Editing the built-in tutorial “${manifest.title}”. Export manifest and paste it into the catalog to ship changes.`
    );

  const openSaved = async (id: string) => {
    const saved = await store.get(id);
    if (!saved) {
      setMessage("That saved draft is gone.");
      return;
    }
    await switchTo(normalizeTutorialRecordingDraft(saved), `Opened saved draft “${saved.title}”.`);
  };

  const newDraft = (onStage: string = readTutorialStageSetting()) => {
    const label = getHostEmulatorManifest(onStage)?.label ?? environment.defaultStageLabel;
    return switchTo(createBlankStudioDraft(onStage, environment), `Started a new draft on ${label}.`);
  };

  const stageLabel = (id: string) => getHostEmulatorManifest(id)?.label ?? environment.defaultStageLabel;

  /**
   * The toolbar's Stage picker. An empty draft simply moves; a draft with
   * content asks first, because a stage change means a new tutorial — the
   * current one is saved (and versioned) and stays reachable from Open.
   */
  const requestStageChange = (next: string) => {
    if (next === stage || status !== "idle" || preview) return;
    writeTutorialStageSetting(next);
    if (!draft.steps.length && !draft.audio) {
      updateMetadata({ launch: launchForStage(next, draft.launch) });
      setMessage(`Stage set to ${stageLabel(next)}.`);
      return;
    }
    setPendingStage(next);
  };

  /**
   * An explicit zoom choice. A stage that paints a fixed window sizes it
   * once, when it opens, so outside a recording or preview the stage reopens
   * at the new size; mid-recording it rescales in place and keeps its state.
   */
  const changeStageZoom = (next: StageZoom) => {
    setStoredZoom(next === "fit" ? null : String(next));
    if (windowSize && status === "idle" && !preview) {
      setStageEpoch((epoch) => epoch + 1);
      setMessage(`Stage reopened at ${formatZoom(next === "fit" ? fitZoom : next)} so the whole ${stageLabel(stage)} window shows.`);
    }
  };

  const stepStageZoom = (direction: -1 | 1) => {
    const next =
      direction < 0
        ? [...STAGE_ZOOM_LEVELS].reverse().find((level) => level < zoom - 0.001)
        : STAGE_ZOOM_LEVELS.find((level) => level > zoom + 0.001);
    if (next !== undefined) changeStageZoom(next);
  };

  const showOpenMenu = async (element: HTMLElement) => {
    try {
      setSavedDrafts((await store.list()).filter((entry) => entry.id !== draft.id && !entry.id.startsWith(VERSION_PREFIX)));
    } catch {
      setSavedDrafts([]);
    }
    setOpenMenu(menuAnchor(element));
  };

  const openMenuItems: ContextMenuItem[] = [
    {
      id: "my-tutorials",
      label: "All my tutorials…",
      icon: <LayoutGrid className="h-3.5 w-3.5" />,
      onSelect: () => window.location.assign(studioHref(undefined, environment))
    },
    { kind: "separator" as const, id: "my-tutorials-sep" },
    { id: "new", label: "New blank draft", icon: <Plus className="h-3.5 w-3.5" />, onSelect: () => void newDraft() },
    ...(savedDrafts.length
      ? [
          { kind: "separator" as const, id: "saved-sep" },
          ...savedDrafts.map((entry) => ({
            id: `saved:${entry.id}`,
            label: `Saved: ${entry.title}`,
            onSelect: () => void openSaved(entry.id)
          }))
        ]
      : []),
    { kind: "separator" as const, id: "built-in-sep" },
    ...BUILT_IN_TUTORIALS.map((manifest) => ({
      id: `built-in:${manifest.id}`,
      label: `Built-in: ${manifest.title}`,
      onSelect: () => void openBuiltIn(manifest)
    }))
  ];

  const clearRecording = async () => {
    recorderRef.current?.clear();
    setStatus("idle");
    const next = clearDraftRecording(draft);
    setDraft(next);
    try {
      await store.put(next);
      setMessage("Recording, persisted audio, and recorded steps cleared from the current draft.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The local recording could not be cleared.");
    }
  };

  const deleteLocalDraft = async () => {
    try {
      await store.delete(draft.id);
      setMessage("The saved local copy was deleted. The current unsaved editor remains open.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The local draft could not be deleted.");
    }
  };

  const updateMetadata = (patch: Partial<TutorialRecordingDraft>) => {
    setDraft((current) => ({ ...current, ...patch, updatedAt: new Date().toISOString() }));
  };

  return {
    captureAndReport, staleScreenshotIds, missingScreenshotIds, screenshotRows, endRecording,
    toggleRecordingPause, beginRecording, selectedStep, showOpenMenu, openMenuItems,
    requestStageChange, stageLabel, newDraft, saveDraft, showVersionMenu, restoreVersion, focusStep,
    previewDraft, copyAiEditingPrompt, exportDraft, exportManifest, clearRecording, deleteLocalDraft,
    importDraft, shipped, shippedState, selectedIndex, stepStageZoom, changeStageZoom, updateMetadata,
    prerequisiteTutorialsLoading, unknownPrerequisites, insertAndFocus, captureStepScreenshot,
    captureSelectedScreenshots, goToStepView,
  };
}

export function safeFilename(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "tutorial";
}

function downloadText(content: string, filename: string): void {
  downloadBlob(new Blob([content], { type: "application/json" }), filename);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) throw new Error("Clipboard access is unavailable. Export the draft instead.");
}
