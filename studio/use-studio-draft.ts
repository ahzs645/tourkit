import { useRecordingUrl } from "./use-recording-url";
import { useHydrated, useBrowserPreference } from "../ui/use-browser-preference";
import type { FocusPickRequest } from "./step-focus-highlights";
import type { TutorialViewState } from "../core/view-context";
import { useLatestRef } from "../shared/use-latest-ref";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  createTutorialIframeController,
  type TutorialIframeController
} from "../player";
import { buildTutorialLaunchUrl, type TutorialMode } from "../core/schema";
import { readTutorialNarrationMode, type TutorialNarrationMode } from "../recording/narration-mode";
import {
  normalizeTutorialRecordingDraft,
  subscribeToSemanticActionSource,
  subscribeToTutorialActionBus,
  tutorialManifestToRecordingDraft,
  TutorialRecorder,
  tutorialRecordingDraftToManifest,
  type TutorialDraftSummary,
  type TutorialRecorderAction,
  type TutorialRecordingDraft,
  type TutorialRecordingPlacement,
} from "../recording";
import {
  readStageOverlayOptions,
  writeStageOverlayOptions,
  DEFAULT_STAGE_OVERLAY_OPTIONS,
  type StageOverlayOptions,
} from "./stage-overlay";
import type { AnchorRect } from "./step-rail";
import { createLatestStepNavigation } from "./step-navigation";
import { useTutorialStudioEnvironment } from "./environment";
import type { TutorialStudioProps, PanelTab, StageZoom } from "./tutorial-studio";

const HISTORY_LIMIT = 100;

const PANEL_WIDTH_KEY = "tourkit:studio-panel-width";
const PANEL_WIDTH_DEFAULT = 480;
export const PANEL_WIDTH_MIN = 320;
export const PANEL_WIDTH_MAX = 960;
const PANEL_HIDDEN_KEY = "tourkit:studio-panel-hidden";
const TIMELINE_COLLAPSED_KEY = "tourkit:studio-timeline-collapsed";
const FOLLOW_STEP_VIEW_KEY = "tourkit:studio-follow-step-view";
/** Same-tab notice that a remembered layout setting changed. */
const LAYOUT_EVENT = "tourkit:studio-panel-width";

function clampPanelWidth(value: number): number {
  return Math.min(PANEL_WIDTH_MAX, Math.max(PANEL_WIDTH_MIN, Math.round(value)));
}

function readPanelWidth(): number {
  try {
    const stored = Number(window.localStorage.getItem(PANEL_WIDTH_KEY));
    return Number.isFinite(stored) && stored > 0 ? clampPanelWidth(stored) : PANEL_WIDTH_DEFAULT;
  } catch {
    return PANEL_WIDTH_DEFAULT;
  }
}

function subscribeLayout(listener: () => void): () => void {
  window.addEventListener("storage", listener);
  window.addEventListener(LAYOUT_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(LAYOUT_EVENT, listener);
  };
}

/**
 * Width of the settings/steps panel, remembered per browser. Read through an
 * external store so the server renders the default and the client adopts the
 * stored width after hydration without a markup mismatch.
 */
function usePanelWidth(): [number, (width: number) => void] {
  const width = useSyncExternalStore(subscribeLayout, readPanelWidth, () => PANEL_WIDTH_DEFAULT);
  const setWidth = useCallback((next: number) => {
    try {
      window.localStorage.setItem(PANEL_WIDTH_KEY, String(clampPanelWidth(next)));
    } catch {
      // Storage may be unavailable; the panel simply keeps its default width.
    }
    window.dispatchEvent(new Event(LAYOUT_EVENT));
  }, []);
  return [width, setWidth];
}

/** A layout choice remembered per browser like the width; null when never set (or cleared). */
function useStoredString(key: string): [string | null, (next: string | null) => void] {
  const value = useSyncExternalStore(
    subscribeLayout,
    () => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null
  );
  const setValue = useCallback(
    (next: string | null) => {
      try {
        if (next === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, next);
      } catch {
        // Storage may be unavailable; the layout then keeps its defaults.
      }
      window.dispatchEvent(new Event(LAYOUT_EVENT));
    },
    [key]
  );
  return [value, setValue];
}

/** An on/off layout choice (panel hidden, timeline folded). */
function useStoredFlag(key: string): [boolean, (next: boolean) => void] {
  const [value, setValue] = useStoredString(key);
  return [value === "1", useCallback((next: boolean) => setValue(next ? "1" : null), [setValue])];
}
const STAGE_ZOOM_KEY = "tourkit:studio-stage-zoom";
export const STAGE_ZOOM_LEVELS = [0.5, 0.67, 0.75, 0.9, 1];
export const STAGE_ZOOM_MIN = STAGE_ZOOM_LEVELS[0];
/** Desktop left around a fitted window, per side. */
const STAGE_FIT_MARGIN = 16;

function parseStageZoom(raw: string | null): StageZoom {
  const value = Number(raw);
  return raw !== null && STAGE_ZOOM_LEVELS.includes(value) ? value : "fit";
}

/** The zoom that shows the whole window in a box, never above 100%. */
export function fitStageZoom(
  box: { width: number; height: number } | null,
  windowSize: { width: number; height: number } | undefined
): number {
  if (!box || !windowSize) return 1;
  const zoom = Math.min(
    1,
    box.width / (windowSize.width + 2 * STAGE_FIT_MARGIN),
    box.height / (windowSize.height + 2 * STAGE_FIT_MARGIN)
  );
  return Math.max(STAGE_ZOOM_MIN, Math.floor(zoom * 100) / 100);
}

/**
 * Local-first authoring studio for recording voice and semantic builder actions.
 * The iframe is a real synthetic fixture; audio capture remains in the parent.
 */
export function useStudioDraft(props: TutorialStudioProps) {
  const {
    initialDraft, openDraftId, subscribeToActions, sourceUrl, draftStore, visualRecorder,
    onDraftChange,
  } = props;
  const environment = useTutorialStudioEnvironment();
  const {
    builtInTutorials: BUILT_IN_TUTORIALS, tracks: TUTORIAL_TRACKS,
    isDeferredTutorialId: isCihTutorialId, loadTutorial: loadBuiltInTutorial,
    stages: HOST_EMULATOR_MANIFESTS, defaultStageId: WORKSPACE_STAGE,
    defaultSnapshotPaths: WORKSPACE_SNAPSHOT_PATHS,
    getStage: getHostEmulatorManifest, launchForStage, stageOfLaunch,
    readPreferredStage: readTutorialStageSetting, writePreferredStage: writeTutorialStageSetting,
    resolvePath: resolveAppPath, viewContext: tutorialViewContext, selectedStepView,
  } = environment;
  const StudioReviewHost = environment.review?.Host;
  const store = useMemo(() => draftStore ?? environment.createDraftStore(), [draftStore, environment]);
  const [draft, setDraftState] = useState<TutorialRecordingDraft>(
    () => initialDraft ?? environment.createInitialDraft?.() ?? environment.createDraft()
  );
  const initialDraftIdRef = useRef(draft.id);
  const requestedDraftIdRef = useRef(openDraftId);
  // Where the draft records and plays: the builder workspace or a host
  // emulator. The choice lives in the draft's launch so exports carry it.
  const stage = stageOfLaunch(draft.launch);
  const hostManifest = getHostEmulatorManifest(stage);
  // Voice or actions-only; a browser-local default read after mount so the
  // server render and the first client render agree.
  const [narrationMode, setNarrationMode] = useBrowserPreference<TutorialNarrationMode>(readTutorialNarrationMode, "voice");
  // Toolbar menus: the Record button's mode choice, and Open (new / saved / built-in).
  const [recordMenu, setRecordMenu] = useState<{ x: number; y: number } | null>(null);
  const [openMenu, setOpenMenu] = useState<{ x: number; y: number } | null>(null);
  const [savedDrafts, setSavedDrafts] = useState<TutorialDraftSummary[]>([]);
  const [status, setStatus] = useState<"idle" | "starting" | "recording" | "paused" | "stopping" | "capturing" | "navigating">("idle");
  const recordingPlacementRef = useRef<TutorialRecordingPlacement>("replace");
  const latestDraftRef = useLatestRef(draft);
  const [screenshotsOpen, setScreenshotsOpen] = useState(false);
  const [selectedScreenshotIds, setSelectedScreenshotIds] = useState<ReadonlySet<string>>(new Set());
  const [selectionDraftId, setSelectionDraftId] = useState(draft.id);
  if (selectionDraftId !== draft.id) {
    setSelectionDraftId(draft.id);
    setSelectedScreenshotIds(new Set());
  }
  const screenshotCaptureRef = useRef<AbortController | null>(null);
  useEffect(() => () => screenshotCaptureRef.current?.abort(), []);
  const [message, setMessage] = useState("Ready to record a synthetic tutorial fixture.");
  const [exportOpen, setExportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [pickingStepId, setPickingStepId] = useState<string | null>(null);
  const [focusPicker, setFocusPicker] = useState<(FocusPickRequest & { stepId: string }) | null>(null);
  const [fixtureAnchors, setFixtureAnchors] = useState<ReadonlySet<string>>(new Set());
  const [anchorRects, setAnchorRects] = useState<ReadonlyMap<string, AnchorRect>>(new Map());
  // In-frame preview: the real player runs the saved draft in the stage,
  // from the focused step (earlier steps caught up) or from the start.
  const [preview, setPreview] = useState<{ mode: TutorialMode; fromStepId: string | null; nonce: number } | null>(null);
  const [previewMode, setPreviewMode] = useState<TutorialMode | null>(null);
  // Undo/redo over whole drafts; consecutive edits within a beat coalesce so
  // typing a title is one undo, not one per keystroke.
  const pastRef = useRef<TutorialRecordingDraft[]>([]);
  const futureRef = useRef<TutorialRecordingDraft[]>([]);
  const lastEditAtRef = useRef(0);
  const [historySize, setHistorySize] = useState({ past: 0, future: 0 });
  const [saveState, setSaveState] = useState<{ status: "saved" | "saving" | "dirty" | "error"; at?: number }>({ status: "saved" });
  const lastVersionAtRef = useRef(0);
  const [versionMenu, setVersionMenu] = useState<{ x: number; y: number } | null>(null);
  const [versions, setVersions] = useState<TutorialDraftSummary[]>([]);
  // A stage change asked for while the draft has content; confirmed below.
  const [pendingStage, setPendingStage] = useState<string | null>(null);
  const [panelWidth, setPanelWidth] = usePanelWidth();
  // The stage gets the whole width while the panel is hidden, and the
  // timeline can fold to its header line; both are remembered per browser.
  const [panelHidden, setPanelHidden] = useStoredFlag(PANEL_HIDDEN_KEY);
  const [timelineCollapsed, setTimelineCollapsed] = useStoredFlag(TIMELINE_COLLAPSED_KEY);
  const [followStepViewSetting, setFollowStepViewSetting] = useStoredString(FOLLOW_STEP_VIEW_KEY);
  const followStepView = followStepViewSetting !== "0";
  const [moreMenu, setMoreMenu] = useState<{ x: number; y: number } | null>(null);
  // Stage zoom, remembered per stage. The box is measured so Fit can follow
  // it; a stage that paints a fixed window waits for that measurement, since
  // the window takes its size once, when it opens.
  const [storedZoom, setStoredZoom] = useStoredString(`${STAGE_ZOOM_KEY}:${stage}`);
  const stageZoom = parseStageZoom(storedZoom);
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const [stageBox, setStageBox] = useState<{ width: number; height: number } | null>(null);
  // Bumped when an explicit zoom change should reopen the stage (see changeStageZoom).
  const [stageEpoch, setStageEpoch] = useState(0);
  useLayoutEffect(() => {
    const box = stageBoxRef.current;
    if (!box) return;
    const measure = () => {
      const width = box.clientWidth;
      const height = box.clientHeight;
      if (width <= 0 || height <= 0) return;
      setStageBox((previous) => (previous && previous.width === width && previous.height === height ? previous : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  const windowSize = hostManifest?.windowSize;
  const fitZoom = fitStageZoom(stageBox, windowSize);
  const zoom = stageZoom === "fit" ? fitZoom : stageZoom;
  const stageReady = stageBox !== null || !windowSize || typeof ResizeObserver === "undefined";
  const audioUrl = useRecordingUrl(draft.audio?.blob);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioTimeMs, setAudioTimeMs] = useState(0);
  // The panel shows one thing at a time: a tab, and within Steps one focused
  // step (or every editor, on request).
  const [panelTab, setPanelTab] = useState<PanelTab>("steps");
  const [liveView, setLiveView] = useState<TutorialViewState>({});
  const liveViewRef = useRef<TutorialViewState>({});
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [expandAll, setExpandAll] = useState(false);
  // What the stage draws on top of the fixture while authoring; per browser.
  const [overlay, setOverlay] = useBrowserPreference<StageOverlayOptions>(readStageOverlayOptions, DEFAULT_STAGE_OVERLAY_OPTIONS);
  const updateOverlay = (patch: Partial<StageOverlayOptions>) =>
    setOverlay((current) => {
      const next = { ...current, ...patch };
      writeStageOverlayOptions(next);
      return next;
    });
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const iframeControllerRef = useRef<TutorialIframeController | null>(null);
  const connectedFrameRef = useRef<HTMLIFrameElement | null>(null);
  const pendingStepViewRef = useRef<{ stepId: string; draftId: string } | null>(null);
  const stepNavigationRef = useRef<ReturnType<typeof createLatestStepNavigation> | null>(null);
  /** The replay the stage last finished, and the view it left, to skip a repeat seek. */
  const seekedRef = useRef<{ frame: HTMLIFrameElement | null; key: string; view: string } | null>(null);
  const actionListenersRef = useRef(new Set<(action: TutorialRecorderAction) => void>());
  const recorderRef = useRef<TutorialRecorder | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  // State setters must not run inside another setter's updater (React re-runs
  // updaters during render, which turns a second setState into a loop), so
  // the updater only records what happened in refs and the bookkeeping
  // state follows in a microtask.
  const editedRef = useRef(false);
  const afterDraftEdit = useCallback(() => {
    window.queueMicrotask(() => {
      if (!editedRef.current) return;
      editedRef.current = false;
      setHistorySize({ past: pastRef.current.length, future: futureRef.current.length });
      setSaveState((state) => (state.status === "saving" ? state : { status: "dirty", at: state.at }));
    });
  }, [setHistorySize, setSaveState]);

  const setDraft = useCallback(
    (next: TutorialRecordingDraft | ((current: TutorialRecordingDraft) => TutorialRecordingDraft), options: { history?: boolean } = {}) => {
      setDraftState((current) => {
        const resolved = typeof next === "function" ? next(current) : next;
        if (resolved === current) return current;
        if (options.history !== false) {
          const now = Date.now();
          if (now - lastEditAtRef.current > 500 || pastRef.current.length === 0) {
            pastRef.current = [...pastRef.current.slice(-(HISTORY_LIMIT - 1)), current];
          }
          lastEditAtRef.current = now;
          futureRef.current = [];
        }
        editedRef.current = true;
        onDraftChange?.(resolved);
        afterDraftEdit();
        return resolved;
      });
    },
    [afterDraftEdit, onDraftChange]
  );

  const undo = useCallback(() => {
    setDraftState((current) => {
      const previous = pastRef.current.pop();
      if (!previous) return current;
      futureRef.current.push(current);
      lastEditAtRef.current = 0;
      editedRef.current = true;
      onDraftChange?.(previous);
      afterDraftEdit();
      return previous;
    });
  }, [afterDraftEdit, onDraftChange]);

  const redo = useCallback(() => {
    setDraftState((current) => {
      const next = futureRef.current.pop();
      if (!next) return current;
      pastRef.current.push(current);
      lastEditAtRef.current = 0;
      editedRef.current = true;
      onDraftChange?.(next);
      afterDraftEdit();
      return next;
    });
  }, [afterDraftEdit, onDraftChange]);

  // The Stage setting is a developer default for fresh drafts only; a draft
  // with recorded steps keeps the stage it was recorded on, and a saved copy
  // restored below brings its own launch.
  const hydrated = useHydrated();
  const [stagePreference, setStagePreference] = useState<typeof readTutorialStageSetting | null>(null);
  if (hydrated && stagePreference !== readTutorialStageSetting) {
    setStagePreference(() => readTutorialStageSetting);
    const preferred = readTutorialStageSetting();
    if (!draft.steps.length && stageOfLaunch(draft.launch) !== preferred) {
      setDraftState({ ...draft, launch: launchForStage(preferred, draft.launch) });
    }
  }

  useEffect(() => {
    let active = true;
    // `?open=<id>` (from the library's card menu) opens a built-in tutorial,
    // or a saved draft with that id; otherwise the last local draft returns.
    const requested = requestedDraftIdRef.current !== undefined ? requestedDraftIdRef.current
      : typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("open");
    // A CIH lesson loads on demand, so the built-in lookup is async too.
    void Promise.all([store.get(requested ?? initialDraftIdRef.current), loadBuiltInTutorial(requested)]).then(([saved, builtIn]) => {
      if (!active) return;
      if (saved) {
        setDraftState(normalizeTutorialRecordingDraft(saved));
        setMessage(requested ? `Opened saved draft “${saved.title}”.` : `Restored local draft “${saved.title}”.`);
      } else if (builtIn) {
        setDraftState(tutorialManifestToRecordingDraft(builtIn));
        setMessage(`Editing the built-in tutorial “${builtIn.title}”. Export manifest and paste it into the catalog to ship changes.`);
      } else if (requested) {
        setMessage(`No tutorial or saved draft is called “${requested}”.`);
      }
    }).catch((error: unknown) => {
      if (!active) return;
      setMessage(error instanceof Error ? error.message : "The local tutorial draft could not be loaded.");
    });
    return () => {
      active = false;
    };
  }, [store, loadBuiltInTutorial]);

  useEffect(() => {
    const emit = (action: TutorialRecorderAction) => {
      for (const listener of actionListenersRef.current) listener(action);
    };
    const unsubscribe = subscribeToActions ? subscribeToActions(emit) : subscribeToTutorialActionBus(emit, environment.inferAnchor);
    return typeof unsubscribe === "function" ? unsubscribe : undefined;
  }, [subscribeToActions, environment.inferAnchor]);

  useEffect(() => {
    recorderRef.current = new TutorialRecorder({
      subscribeToActions: (listener) => {
        actionListenersRef.current.add(listener);
        return () => actionListenersRef.current.delete(listener);
      },
      visualRecorder
    });
    return () => recorderRef.current?.clear();
  }, [visualRecorder]);


  const authoringUrl = useMemo(() => {
    if (typeof sourceUrl === "function") return sourceUrl(draft);
    if (sourceUrl) return sourceUrl;
    return buildTutorialLaunchUrl(draft.launch);
  }, [draft, sourceUrl]);

  // Previewing swaps the frame to the real runtime: the authoring flag goes,
  // the draft is named by id (resolved from this browser's draft store), a
  // nonce forces a fresh run, and tutorialStep starts it at the focused step.
  const resolvedSourceUrl = useMemo(() => {
    if (!preview) return authoringUrl;
    const { tutorialAuthor: _authoring, ...hash } = draft.launch.hash;
    const launch = buildTutorialLaunchUrl({ ...draft.launch, hash });
    const params = new URLSearchParams({
      tutorial: `draft:${draft.id}`,
      tutorialMode: preview.mode,
      tutorialRun: String(preview.nonce),
      ...(preview.fromStepId ? { tutorialStep: preview.fromStepId } : {}),
    });
    const base = typeof sourceUrl === "function" ? sourceUrl({ ...draft, launch: { ...draft.launch, hash } }) : launch;
    return `${base}${base.includes("#") ? "&" : "#"}${params.toString()}`;
  }, [authoringUrl, draft, preview, sourceUrl]);
  // Identity of the mounted stage frame; null until a windowed stage is measured.
  const stageFrameKey = stageReady ? `${resolvedSourceUrl}#${stageEpoch}` : null;

  const startPreview = async (fromStepId: string | null, mode: TutorialMode) => {
    if (status !== "idle") return;
    try {
      const manifest = tutorialRecordingDraftToManifest(draft); // Validate before launching.
      const playable = new Set(manifest.chapters.flatMap((chapter) => chapter.steps.map((step) => step.id)));
      const requested = fromStepId;
      if (fromStepId && !playable.has(fromStepId)) {
        const at = draft.steps.findIndex((step) => step.id === fromStepId);
        fromStepId = draft.steps.slice(at + 1).find((step) => playable.has(step.id))?.id ?? null;
        if (!fromStepId) { setMessage("This explanation belongs to the reading guide. There is no later playable step; use Preview all to preview the actions."); return; }
      }
      await store.put(draft);
      setSaveState({ status: "saved", at: Date.now() });
      setPreview({ mode, fromStepId, nonce: Date.now() });
      const index = fromStepId ? draft.steps.findIndex((step) => step.id === fromStepId) : -1;
      setMessage(
        requested && requested !== fromStepId ? `The explanation belongs to the reading guide. Previewing the next playable step (${index + 1}).`
          : index > 0
          ? `Previewing from step ${index + 1}: the player catches the earlier steps up first.`
          : "Previewing the whole tutorial in the stage."
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The draft is not a valid tutorial yet.");
    }
  };

  const stopPreview = () => {
    setPreview(null);
    setMessage("Back to authoring.");
  };

  const connectIframe = useCallback(() => {
    stepNavigationRef.current?.cancel();
    iframeControllerRef.current?.destroy();
    const iframe = iframeRef.current;
    if (!iframe) return;
    const controller = createTutorialIframeController(iframe);
    iframeControllerRef.current = controller;
    connectedFrameRef.current = iframe;
    liveViewRef.current = {}; setLiveView({});
    controller.subscribeView((state, ready) => { liveViewRef.current = ready ? state : {}; setLiveView(ready ? state : {}); });
    const subscribe = subscribeToSemanticActionSource(controller.subscribe, environment.inferAnchor);
    subscribe((action) => {
      for (const listener of actionListenersRef.current) listener(action);
    });
    setMessage((current) => (current.startsWith("Previewing") ? current : "Tutorial fixture loaded. Actions in the iframe can now be recorded."));
  }, [environment.inferAnchor, setMessage]);

  // The fixture iframe is server-rendered, so it can finish loading before
  // hydration attaches a React onLoad handler — the studio would then sit
  // "ready to record" while never receiving a single action from the frame.
  // Bind natively and adopt a frame that has already loaded.
  useEffect(() => {
    // The frame element is keyed on its URL (and zoom reopenings), so rebind
    // whenever that key changes.
    void stageFrameKey;
    const iframe = iframeRef.current;
    if (!iframe) return;
    const onLoad = () => connectIframe();
    iframe.addEventListener("load", onLoad);
    const loaded = iframe.contentDocument;
    if (loaded && loaded.readyState === "complete" && loaded.location.href !== "about:blank") onLoad();
    return () => iframe.removeEventListener("load", onLoad);
  }, [connectIframe, stageFrameKey]);

  useEffect(() => () => { stepNavigationRef.current?.cancel(); iframeControllerRef.current?.destroy(); }, []);

  return {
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
    exportOpen, setExportOpen, shareOpen, setShareOpen, screenshotsOpen, setScreenshotsOpen,
    selectedScreenshotIds, message, setSelectedScreenshotIds, recordMenu, setRecordMenu, openMenu,
    WORKSPACE_STAGE, HOST_EMULATOR_MANIFESTS, pendingStage, historySize, versionMenu, versions,
    moreMenu, setMoreMenu, StudioReviewHost, importInputRef, panelWidth, resolvedSourceUrl,
    hostManifest, stopPreview, previewMode, setPreviewMode, startPreview, setFollowStepViewSetting,
    updateOverlay, stageBoxRef, stageReady, audioPlaying, audioTimeMs, timelineCollapsed,
    setTimelineCollapsed, stageZoom, setPanelWidth, panelTab, audioUrl, setAudioPlaying,
    setAudioTimeMs, TUTORIAL_TRACKS, expandAll, fixtureAnchors, WORKSPACE_SNAPSHOT_PATHS, anchorRects,
  };
}
