"use client";

import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactElement } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, CircleHelp, Copy, FileDown, FileText, Film, History, Image as ImageIcon, Languages, LayoutTemplate, MessageCircle, MousePointer2, PanelLeft, Play, Plus, Redo2, RotateCcw, Scan, Search, SquarePen, Trash2, Undo2, Upload, Waypoints, X } from "lucide-react";
import { exportBrowserCaptureZip, importBrowserCapture, parseBrowserCapture } from "../browser-capture";
import type { BrowserCapturePackage, BrowserCaptureStep, BrowserCaptureTarget } from "../browser-capture/types";
import { createScreenshotWalkthrough, screenshotFrameForStep } from "../browser-capture/screenshot-walkthrough";
import { addWrittenSteps, answerFields, createWrittenLesson, emptyLesson, feedbackStep, insertOutline, insertOnRoute, newAnswer, questionAnswers, type RoutePlace, SCENE_ACCENT, syncScenes, writtenOutline } from "../browser-capture/scene";
import { clipLabel, insertVideoSteps, withoutUnusedMedia } from "../browser-capture/media";
import { captureLanguages, translateBrowserCapture } from "../browser-capture/translation";
import { captureResults, type CaptureRun } from "../browser-capture/results";
import { canResumeCaptureAt } from "../browser-capture/resume";
import { entryStep } from "../browser-capture/practice";
import type { TutorialScreenshot } from "../core/screenshot";
import { languageName } from "../core/translation";
import type { Outline, OutlineStep } from "../shared/outline";
import type { TutorialStepSetStore } from "../shared/step-sets";
import { OutlineDialog } from "../studio/outline-dialog";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { ContextMenu } from "../ui/context-menu";
import { CHECKBOX_ROW } from "../ui/control-styles";
import { IconButton } from "../ui/icon-button";
import { Input } from "../ui/input";
import { Select } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { applyCaptureTextBatch, captureFileName, captureTargetLabel, downloadCaptureFile, duplicateCaptureStep, moveCaptureStep, removeCaptureStep, replaceCaptureCheckpoint, replaceCaptureTargetText, saveCaptureElementEdit, updateCaptureStep } from "./model";
import { captureReadingMarkdown, exportCaptureReadingGuide } from "./reading-export";
import { createCaptureStudioSample } from "./sample";
import { CaptureReplaySurface, type CaptureReplaySurfaceHandle } from "./replay-surface";
import { ReconstructionEditor } from "./reconstruction-editor";
import type { PathLine } from "./path-map-layout";
import { PracticeEditor } from "./practice-editor";
import { LearnerResults } from "./learner-results";
import { connectionPlace, linePlace, newAnswerConnection, stepConnections, StepRoutes, type StepConnection } from "./step-routes";
import { BrowserCapturePlayer } from "./player";
import { ScreenshotEditor } from "./screenshot-editor";
import { ScreenshotWalkthroughPlayer } from "./screenshot-player";
import { CheckpointPicker } from "./checkpoint-picker";
import { ElementAppearance, type AppearanceSelection } from "./element-appearance";
import { clearCaptureRuns, listCaptureRuns, readCaptureStudioDraft, saveCaptureRuns, saveCaptureRestorePoint, saveCaptureStudioDraft } from "./storage";
import { useCaptureEditHistory } from "./edit-history";
import { FindReplace } from "./find-replace";
import { RestorePoints } from "./restore-points";
import { saveScreenshotMarkup } from "./screenshot-edits";
import { SegmentedControl } from "./segmented-control";
import { Translations } from "./translations";
import { ClipEditor, readVideo, VideoSteps } from "./video-steps";
import "./capture-studio.css";

export interface CaptureStudioProps {
  initialCapture?: BrowserCapturePackage;
  onCaptureChange?: (capture: BrowserCapturePackage) => void;
  /** `language` is set for a screenshot walkthrough, which holds one language. An interface tutorial holds them all. */
  exportInteractive?: (capture: BrowserCapturePackage, mode?: "interface" | "screenshot", language?: string) => Promise<Blob>;
  /** Receives the lesson in the language chosen for exports. */
  exportGuide?: (capture: BrowserCapturePackage, format: "html" | "docx" | "pdf") => Promise<Blob>;
  /** Where steps saved for reuse are kept. Defaults to this browser. */
  stepSets?: TutorialStepSetStore;
  /** Learners' runs to show on the path map, from the player's `onRun`. Results files can be added in Studio as well. */
  results?: readonly CaptureRun[];
  className?: string;
}

// The map brings a drawing and a layout library, which most editing never needs.
const PathMapView = lazy(() => import("./path-map-view").then((module) => ({ default: module.PathMapView })));
const phoneViewport = { width: 390, height: 844 };

function imageFromFile(file: File): Promise<TutorialScreenshot> {
  return new Promise((resolve, reject) => {
    if (file.type !== "image/png" || file.size > 5_999_970) { reject(new Error("Choose a PNG under 6 MB.")); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The screenshot could not be read."));
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const image = new window.Image();
      image.onerror = () => reject(new Error("This file is not a readable PNG."));
      image.onload = () => {
        if (image.naturalWidth > 4096 || image.naturalHeight > 4096) { reject(new Error("Screenshots can be up to 4096 pixels in each direction.")); return; }
        resolve({ dataUrl, width: image.naturalWidth, height: image.naturalHeight, alt: file.name, provenance: { engine: "import", capturedAt: new Date().toISOString() } });
      };
      image.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/** Redrawing a written screen on every keystroke would flash, so wait for a pause in the typing. */
function useSettledCapture(capture: BrowserCapturePackage | null, waits: boolean) {
  const [settled, setSettled] = useState(capture);
  const sameSteps = capture && settled && capture.id === settled.id && capture.steps.length === settled.steps.length && capture.steps.every((step, index) => step.id === settled.steps[index]!.id);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(capture), waits ? 300 : 0);
    return () => clearTimeout(timer);
  }, [capture, waits]);
  return waits && sameSteps ? settled : capture;
}

function ActionGlyph({ action }: { action: BrowserCaptureStep["action"] }): ReactElement {
  return action === "input" || action === "change" ? <SquarePen size={13} /> : action === "continue" ? <FileText size={13} /> : <MousePointer2 size={13} />;
}

export function CaptureStudio({ initialCapture, onCaptureChange, exportInteractive, exportGuide = exportCaptureReadingGuide, stepSets, results: hostRuns, className = "" }: CaptureStudioProps): ReactElement {
  const source = useRef(initialCapture);
  const { capture, current: captureRef, change: commit, reset: resetHistory, travel, canUndo, canRedo } = useCaptureEditHistory(() => initialCapture ? parseBrowserCapture(initialCapture) : null, onCaptureChange);
  const [selectedId, setSelectedId] = useState(initialCapture?.steps[0]?.id ?? "");
  const change = (next: BrowserCapturePackage, group?: string) => commit(syncScenes(next, captureRef.current), group);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [phonePreview, setPhonePreview] = useState(false);
  const [screenshotPreview, setScreenshotPreview] = useState(false);
  const [view, setView] = useState<"interface" | "screenshot" | "map">("interface");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(() => capture ? `Opened ${capture.steps.length} captured steps.` : "");
  const [error, setError] = useState("");
  const [picking, setPicking] = useState<"target" | "appearance" | "control" | false>(false);
  const chosen = useRef<(target: BrowserCaptureTarget) => void>(null);
  const [appearanceSelection, setAppearanceSelection] = useState<AppearanceSelection>();
  const [appearanceScope, setAppearanceScope] = useState<"step" | "page">("step");
  const stopPicking = () => { setPicking(false); setAppearanceSelection(undefined); };
  const [dialog, setDialog] = useState<"find" | "versions" | "outline" | "lesson" | "translations" | "video" | "results">();
  /** Chosen for the preview and for exports in one language. */
  const [chosenLanguage, setLanguage] = useState<string>();
  const languages = capture ? captureLanguages(capture) : [];
  const language = chosenLanguage && languages.includes(chosenLanguage) ? chosenLanguage : languages[0];
  const inLanguage = language && language !== languages[0] ? ` in ${languageName(language, "en")}` : "";
  const [targetText, setTargetText] = useState("");
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [exportMenu, setExportMenu] = useState<{ x: number; y: number }>();
  const [addMenu, setAddMenu] = useState<{ x: number; y: number }>();
  const [connectMenu, setConnectMenu] = useState<{ x: number; y: number; to?: string; connections: StepConnection[] }>();
  const [placeMenu, setPlaceMenu] = useState<{ x: number; y: number; place: RoutePlace }>();
  /** Where the steps from the text dialog go, when it was opened from the map. */
  const [outlinePlace, setOutlinePlace] = useState<RoutePlace>();
  const [previewAt, setPreviewAt] = useState<"step" | "start">("step");
  const [previews, setPreviews] = useState(0);
  const [addedRuns, setAddedRuns] = useState<CaptureRun[]>([]);
  const titleInput = useRef<HTMLInputElement>(null);
  const nameNewStep = useRef(false);
  const nameNewAnswer = useRef<string>(undefined);
  const inspector = useRef<HTMLElement>(null);
  const [analyzing,setAnalyzing] = useState(false);
  const [showWarnings, setShowWarnings] = useState(false);
  const [recovery, setRecovery] = useState<BrowserCapturePackage | null>(null);
  const [saved, setSaved] = useState<{ capture: BrowserCapturePackage; message: string }>();
  const [storageReady, setStorageReady] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const screenshotInput = useRef<HTMLInputElement>(null);
  const replay = useRef<CaptureReplaySurfaceHandle>(null);
  const selectedIndex = Math.max(0, capture?.steps.findIndex((step) => step.id === selectedId) ?? 0);
  const selected = capture?.steps[selectedIndex];
  const hasScreenshotWalkthrough = capture?.steps.some((step) => !step.disabled && screenshotFrameForStep(capture, step)?.screenshot);
  const captureId = capture?.id;
  useEffect(() => {
    setAddedRuns([]);
    if (!captureId) return;
    let active = true;
    void listCaptureRuns(captureId).then((runs) => { if (active) setAddedRuns(runs); }, () => {});
    return () => { active = false; };
  }, [captureId]);
  const results = useMemo(() => capture ? captureResults(capture, [...hostRuns ?? [], ...addedRuns]) : undefined, [capture, hostRuns, addedRuns]);
  const missingAssets = capture?.warnings.some(({ code }) => ["asset-permission", "asset-unavailable", "unsupported-asset", "asset-limit", "asset-time-limit"].includes(code));
  const open = (next: BrowserCapturePackage) => {
    setSelectedId(next.steps[0]?.id ?? ""); setMode("edit"); setPhonePreview(false); setView("interface"); setVariables({}); setRecovery(null); setDialog(undefined); setAnalyzing(false);
    stopPicking(); setTargetText(""); setMessage(`Opened ${next.steps.length} captured steps.`); setError("");
  };
  const replace = (next: BrowserCapturePackage) => { resetHistory(next); open(next); onCaptureChange?.(next); };
  // Parent updates are inputs. Echoing them back as edits can cause a controlled
  // studio to repeatedly reopen the same lesson and lose its selection.
  useEffect(() => {
    if (source.current === initialCapture) return;
    source.current = initialCapture;
    if (!initialCapture || initialCapture === captureRef.current) return;
    const next = parseBrowserCapture(initialCapture);
    resetHistory(next); open(next); setStorageReady(false);
  }, [initialCapture]);
  const [previousSelection, setPreviousSelection] = useState(selectedId);
  if (previousSelection !== selectedId) {
    setPreviousSelection(selectedId);
    stopPicking();
    setTargetText("");
    setAppearanceScope("step");
  }
  useEffect(() => {
    let active = true;
    void readCaptureStudioDraft(initialCapture?.id).then((saved) => {
      if (active && saved && (!initialCapture || saved.updatedAt > initialCapture.updatedAt)) setRecovery(saved);
    }).catch(() => {}).finally(() => { if (active) setStorageReady(true); });
    return () => { active = false; };
  }, [initialCapture]);
  const invalid = capture && (!capture.title.trim() || capture.steps.some(
    step => !step.title.trim() || (step.screenshot && !step.screenshot.alt.trim()),
  ));
  const stage = useSettledCapture(capture, Boolean(selected?.scene || invalid));
  const canSave = storageReady && capture && recovery?.id !== capture.id && !invalid;
  const storageStatus = invalid ? "Add the required titles and image descriptions to save these edits."
    : saved && saved.capture === capture ? saved.message
    : canSave ? "Saving edits locally…" : "Changes are kept in this browser.";
  useEffect(() => {
    if (!capture || !canSave) return;
    let active = true;
    const timer = setTimeout(() => {
      void saveCaptureStudioDraft(capture).then(() => { if (active) setSaved({ capture, message: "Saved in this browser" }); }).catch(() => { if (active) setSaved({ capture, message: "Local storage is unavailable. Save a package to keep your edits." }); });
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [capture, canSave]);

  const run = async (operation: () => Promise<void>) => {
    setBusy(true); setError(""); setExportMenu(undefined);
    try { await operation(); } catch (caught) { setError(caught instanceof Error ? caught.message : "The operation could not be completed."); }
    finally { setBusy(false); }
  };
  const openFile = (file?: File) => { if (file) void run(async () => replace(await importBrowserCapture(file))); };
  const patch = (partial: Partial<BrowserCaptureStep>, group?: string) => {
    if (captureRef.current && selected) change(updateCaptureStep(captureRef.current, selected.id, partial), group ? `${selected.id}:${group}` : undefined);
  };
  /** Show a step that was just added, ready to be named. */
  const showNewStep = (next: BrowserCapturePackage, id: string, notice: string) => {
    change(next); setSelectedId(id); stopPicking(); setMessage(notice);
    if (view === "screenshot") setView("interface");
    nameNewStep.current = true;
  };
  useEffect(() => { if (nameNewStep.current) { nameNewStep.current = false; titleInput.current?.focus(); titleInput.current?.select(); } }, [selectedId]);
  useEffect(() => {
    const field = nameNewAnswer.current && inspector.current?.querySelector<HTMLInputElement>(`input[aria-label="${nameNewAnswer.current}"]`);
    if (field) { nameNewAnswer.current = undefined; field.focus(); field.select(); }
  }, [capture, selectedId]);
  const addSteps = (outline: { steps: readonly OutlineStep[] }, notice: string, place?: RoutePlace, kind?: "feedback") => {
    const current = captureRef.current;
    if (!current) return;
    const next = place ? insertOnRoute(current, place, outline.steps, kind) : insertOutline(current, outline.steps, selected?.id);
    showNewStep(next.capture, next.firstId, notice);
  };
  const addFeedback = (answer: { nodeId: number; label: string }) => {
    const current = captureRef.current;
    if (!current || !selected?.scene) return;
    const feedback = { ...feedbackStep(answer.label, "Explain why, then let the learner try again.", selected.id), scene: { kind: "feedback" as const, ...(selected.scene.accent ? { accent: selected.scene.accent } : {}) } };
    const answers = questionAnswers(selected).map((item) => item.nodeId === answer.nodeId ? { ...item, to: feedback.id } : item);
    const linked = updateCaptureStep(current, selected.id, answerFields(answers, selected.scene, selected.sourceDocumentId));
    showNewStep(addWrittenSteps(linked, current.steps.indexOf(selected) + 1, [feedback]), feedback.id, "Feedback step added.");
  };
  const changeSceneKind = (kind: "reading" | "question" | "feedback") => {
    if (!selected?.scene || kind === selected.scene.kind) return;
    const { answers: _answers, ...scene } = selected.scene;
    if (kind !== "question") { patch({ scene: { ...scene, kind }, action: "continue", target: undefined, links: undefined, scored: undefined }); return; }
    const right = { ...newAnswer([], "Right answer"), right: true };
    patch({ action: "click", scored: true, ...answerFields([right, newAnswer([right], "Another answer")], { ...scene, kind }, selected.sourceDocumentId) });
  };
  const placeSteps = (place: RoutePlace | undefined) => [
    { id: "text", label: "Text step", icon: <FileText size={14} />, onSelect: () => addSteps({ steps: [{ title: "New step", instruction: "" }] }, "Text step added.", place) },
    { id: "question", label: "Question", icon: <CircleHelp size={14} />, onSelect: () => addSteps({ steps: [{ title: "New question", instruction: "", answers: [{ label: "Right answer", right: true }, { label: "Another answer", right: false }] }] }, "Question added.", place) },
    // Feedback follows an answer, so it is offered only where it would be seen.
    ...(place && !place.main && capture?.steps.find((step) => step.id === place.from)?.scene?.kind === "question"
      ? [{ id: "feedback", label: "Feedback on this answer", icon: <MessageCircle size={14} />, onSelect: () => addSteps({ steps: [{ title: "Not quite", instruction: `Explain why, then let the learner ${place.to === place.from ? "try again" : "go on"}.` }] }, "Feedback step added.", place, "feedback") }] : []),
    { id: "outline", label: "From text or a saved set…", icon: <Upload size={14} />, onSelect: () => { setOutlinePlace(place); setDialog("outline"); } },
  ];
  /** Send one way out of a step to another step, or to a new one. */
  const follow = (from: string, connection: StepConnection, to: string | undefined, at: { x: number; y: number }) => {
    const current = captureRef.current, step = current?.steps.find((item) => item.id === from);
    if (!current || !step) return;
    if (to === undefined) { setPlaceMenu({ ...at, place: connectionPlace(current.steps, step, connection) }); return; }
    const next = updateCaptureStep(current, from, connection.patch(to));
    if (connection.key === "new") nameNewAnswer.current = `Answer ${questionAnswers(step).length + 1}`;
    change(next); setMessage(connection.key === "new" ? "Answer added." : "Path changed.");
  };
  const insertOnLine = (line: PathLine, at: { x: number; y: number }) => setPlaceMenu({ ...at, place: linePlace(line.from, line.to, line.routes) });
  const preview = () => {
    setScreenshotPreview(Boolean(view === "screenshot" && hasScreenshotWalkthrough)); stopPicking(); setPreviewAt("step"); setMode("preview");
  };
  const connect = (from: string, to: string | undefined, at: { x: number; y: number }) => {
    const current = captureRef.current;
    const step = current?.steps.find((item) => item.id === from);
    if (!current || !step) return;
    setSelectedId(from);
    const connections = [...stepConnections(current.steps, step), ...[newAnswerConnection(step)].filter((item) => item !== undefined)];
    if (connections.length === 1) follow(from, connections[0]!, to, at);
    else setConnectMenu({ ...at, to, connections });
  };
  const savePackage = () => { if (capture) void run(async () => { const saved = parseBrowserCapture(withoutUnusedMedia(capture)); downloadCaptureFile(await exportBrowserCaptureZip(saved), captureFileName(saved.title, ".tourkit")); setMessage("Editable package saved. Import it to continue editing."); }); };
  const downloadGuide = (format: "html" | "docx" | "pdf") => {
    if (!capture) return;
    void run(async () => {
      const blob = await exportGuide(translateBrowserCapture(parseBrowserCapture(capture), language!), format);
      downloadCaptureFile(blob, captureFileName(capture.title, `-guide.${format}`));
      setMessage(`Reading guide exported${inLanguage}.`);
    });
  };
  const downloadInteractive = (exportMode: "interface" | "screenshot") => {
    if (!capture || !exportInteractive) return;
    void run(async () => {
      const suffix = exportMode === "screenshot" ? "-screenshots.html" : ".html";
      downloadCaptureFile(await exportInteractive(withoutUnusedMedia(capture), exportMode, exportMode === "screenshot" ? language : undefined), captureFileName(capture.title, suffix));
      setMessage(exportMode === "screenshot" ? `Offline screenshot walkthrough exported${inLanguage}.` : "Standalone interactive tutorial exported.");
    });
  };
  const selectStep = (index: number) => { if (capture?.steps[index]) setSelectedId(capture.steps[index]!.id); };
  // Practice controls ask for an element and say what to do with it.
  const choose = (callback: (target: BrowserCaptureTarget) => void) => {
    if (picking === "control") { stopPicking(); return; }
    setAppearanceSelection(undefined);
    setView("interface"); setPicking("control"); chosen.current = callback;
    setMessage("Select an element on the captured page.");
  };
  const pick = (kind: "target" | "appearance") => {
    if (picking === kind) { stopPicking(); return; }
    setAppearanceSelection(undefined);
    setView("interface"); setPicking(kind);
    setMessage(kind === "target" ? "Select the element this step should point to." : "Select the element you want to edit.");
  };
  const chooseElement = (target: BrowserCaptureTarget, element: Element) => {
    if (picking === "appearance") {
      const text = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && !!node.nodeValue?.trim()).map((node) => node.nodeValue).join("");
      setAppearanceSelection({ target, tag: element.tagName.toLowerCase(), ...(text ? { text: text.slice(0, 4000) } : {}) });
      setMessage(`Editing ${captureTargetLabel(target)}.`);
    } else if (picking === "target") {
      patch({ target }); setPicking(false); setMessage(`Target set to ${captureTargetLabel(target)}.`);
    } else if (picking === "control") {
      chosen.current?.(target); setPicking(false); setMessage(`Selected ${captureTargetLabel(target)}.`);
    }
  };
  const editTargetText = () => {
    if (!capture || !selected) return;
    try { change(replaceCaptureTargetText(capture, selected.id, targetText)); setMessage("Captured interface text updated. Review screenshots separately."); setError(""); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "This text could not be edited."); }
  };
  const snapshotUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]; event.currentTarget.value = "";
    if (file && capture && selected) void run(async () => {
      const screenshot = await imageFromFile(file);
      const current = captureRef.current;
      if (current?.id !== capture.id || !current.steps.some((step) => step.id === selected.id)) throw new Error("The step changed while the image was loading.");
      change({ ...updateCaptureStep(current, selected.id, { screenshot }), privacy: { ...current.privacy, mode: "unreviewed" } });
      setMessage("Screenshot replaced. Review the new image before sharing.");
    });
  };
  const travelEdit = (direction: "undo" | "redo") => {
    if (busy || !travel(direction)) return;
    setPicking(false); setAppearanceSelection(undefined); setError("");
    setMessage(direction === "undo" ? "Edit undone." : "Edit redone.");
    const steps = captureRef.current?.steps ?? [];
    if (!steps.some((step) => step.id === selectedId)) setSelectedId(steps[Math.min(selectedIndex, steps.length - 1)]?.id ?? "");
  };
  const checkpointedChange = async (before: BrowserCapturePackage, next: BrowserCapturePackage, reason: string) => {
    const validated = parseBrowserCapture(next);
    if (captureRef.current !== before) throw new Error("The draft changed. Review the current draft and try again.");
    await saveCaptureRestorePoint(before, reason);
    if (captureRef.current !== before) throw new Error("The draft changed while saving its restore point.");
    change(validated);
  };
  const chosenStep = capture?.steps.find((step, index) => index >= selectedIndex && !step.disabled) ?? capture?.steps.findLast((step) => !step.disabled);
  const firstStep = capture?.steps[entryStep(capture)];
  const previewStep = previewAt === "start" ? firstStep : chosenStep;
  const canEditAcrossPage = Boolean(appearanceSelection && (appearanceSelection.target.documentId || capture?.pages?.length === 1 ||
    (capture?.events.filter((event) => event.type === 4).length ?? 0) <= 1));
  const canvasEditor = capture && selected && picking === "appearance" && appearanceSelection ? {
    target: appearanceSelection.target,
    content: <div className="tk-capture-inline-editor">
      <div className="tk-capture-inline-editor-header"><strong>Edit element</strong>
        <IconButton aria-label="Close element editor" icon={<X size={14} />} onClick={() => setAppearanceSelection(undefined)} />
      </div>
      <ElementAppearance key={`${appearanceSelection.target.documentId ?? ""}:${appearanceSelection.target.nodeId}`}
        selection={appearanceSelection} stepId={selected.id} edits={capture.elementEdits ?? []} readImage={imageFromFile}
        scope={canEditAcrossPage ? appearanceScope : "step"} onSave={(id, edit) => {
          if (!captureRef.current) return;
          change(saveCaptureElementEdit(captureRef.current, id, edit));
          setMessage(edit ? "Interface element edit saved." : "Interface element edit removed.");
        }} />
    </div>,
  } : undefined;

  return <div className={`tk-capture tk-capture-studio ${className}`} onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }} onDrop={(event) => { if (!dialog && event.dataTransfer.files.length) { event.preventDefault(); openFile(event.dataTransfer.files[0]); } }}
    onKeyDown={(event) => {
      if (mode !== "edit" || !(event.metaKey || event.ctrlKey) || event.altKey ||
        (event.target as Element).closest("input,textarea,[contenteditable=true]")) return;
      const key = event.key.toLowerCase();
      if (key === "z" || key === "y") {
        // Behind a dialog nothing is undone, neither here nor by the browser, which would restore the last field typed in.
        event.preventDefault();
        if (dialog || analyzing) return;
        travelEdit(key === "y" || event.shiftKey ? "redo" : "undo");
      }
    }}>
    {dialog === "lesson" && <OutlineDialog className="tk-capture" title="Write a lesson" action="Create lesson with" questions store={stepSets} onClose={() => setDialog(undefined)} onAdd={(outline) => void run(async () => {
      replace(parseBrowserCapture(createWrittenLesson(outline))); setMessage(`Lesson created with ${outline.steps.length} steps.`);
    })} />}
    {dialog === "video" && <VideoSteps title={capture ? "Add steps from a video" : "Make a lesson from a video"} videos={capture?.media} onClose={() => setDialog(undefined)} onAdd={(media, stops) => void run(async () => {
      const current = captureRef.current;
      const made = insertVideoSteps(current ?? emptyLesson(media.name.replace(/\.[^.]+$/, "") || "Video lesson"), media, stops, current ? selected?.id : undefined);
      parseBrowserCapture(made.capture);
      if (current) { setDialog(undefined); showNewStep(made.capture, made.firstId, "Video added."); }
      else { replace(made.capture); setMessage("Lesson created from the video."); }
    })} />}
    {capture && dialog === "outline" && <OutlineDialog className="tk-capture" title="Add steps from text" action="Add" questions store={stepSets} currentText={writtenOutline(capture)} onClose={() => setDialog(undefined)}
      onAdd={(outline) => { setDialog(undefined); addSteps(outline, `${outline.steps.length} ${outline.steps.length === 1 ? "step" : "steps"} added.`, outlinePlace); }} />}
    <ContextMenu open={Boolean(connectMenu)} x={connectMenu?.x ?? 0} y={connectMenu?.y ?? 0} ariaLabel="Which route goes here?" onClose={() => setConnectMenu(undefined)}
      items={(connectMenu?.connections ?? []).map((connection) => ({ id: connection.key, label: connection.label, onSelect: () => { if (selected) follow(selected.id, connection, connectMenu!.to, connectMenu!); } }))} />
    <ContextMenu open={Boolean(placeMenu)} x={placeMenu?.x ?? 0} y={placeMenu?.y ?? 0} ariaLabel="Add a step here" onClose={() => setPlaceMenu(undefined)} items={placeMenu ? placeSteps(placeMenu.place) : []} />
    <input ref={fileInput} type="file" accept=".tourkit,.zip,.json,application/zip,application/json" className="tk-capture-visually-hidden" aria-label="Import capture package" onChange={(event) => { openFile(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
    <input ref={screenshotInput} type="file" accept="image/png" className="tk-capture-visually-hidden" aria-label="Replace screenshot" onChange={snapshotUpload} />
    <header className="tk-capture-header">
      <div className="tk-capture-brand"><span className="tk-capture-logo"><MousePointer2 size={18} /></span>
        <div><strong>Tourkit <span>Capture Studio</span></strong><span className="tk-capture-subtitle">{capture ? `${capture.steps.length} steps · Editable capture` : "Turn a recorded interface into a tutorial"}</span></div>
      </div>
      <div className="tk-capture-header-actions">
        <Button disabled={busy} onClick={() => fileInput.current?.click()} leftIcon={<Upload size={15} />}>Import</Button>
        {capture && <>
          <Button title={mode === "edit" ? "Preview from the selected step" : undefined} leftIcon={mode === "edit" ? <Play size={15} /> : <SquarePen size={15} />} onClick={() => {
            if (mode === "edit") preview(); else setMode("edit");
          }}>{mode === "edit" ? "Preview" : "Edit"}</Button>
          <Button variant="primary" disabled={busy} onClick={savePackage} leftIcon={<FileDown size={15} />}>Save package</Button>
          <Button iconOnly aria-label="More export options" title="More export options" aria-haspopup="menu" aria-expanded={Boolean(exportMenu)} disabled={busy} leftIcon={<ChevronDown size={17} />}
            onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); setExportMenu({ x: box.left, y: box.bottom + 4 }); }} />
          <ContextMenu open={Boolean(exportMenu)} x={exportMenu?.x ?? 0} y={exportMenu?.y ?? 0} ariaLabel="More export options" onClose={() => setExportMenu(undefined)} items={[
            { id: "html", label: "HTML reading guide", onSelect: () => downloadGuide("html") },
            { id: "docx", label: "Word guide", onSelect: () => downloadGuide("docx") },
            { id: "pdf", label: "PDF guide", onSelect: () => downloadGuide("pdf") },
            { id: "markdown", label: "Markdown guide", onSelect: () => downloadCaptureFile(new Blob([captureReadingMarkdown(translateBrowserCapture(capture, language!))], { type: "text/markdown" }), captureFileName(capture.title, "-guide.md")) },
            { id: "interactive", label: `Interactive HTML${exportInteractive ? "" : " (not configured)"}`, disabled: !exportInteractive, onSelect: () => downloadInteractive("interface") },
            { id: "screenshots", label: "Screenshot walkthrough HTML", disabled: !exportInteractive || !hasScreenshotWalkthrough, onSelect: () => downloadInteractive("screenshot") },
          ]} />
        </>}
      </div>
    </header>
    {capture && mode === "edit" && <div className="tk-capture-history-bar" role="group" aria-label="Editing tools">
      <IconButton aria-label="Undo" title="Undo (⌘Z)" icon={<Undo2 size={16} />} disabled={!canUndo || busy} onClick={() => travelEdit("undo")} />
      <IconButton aria-label="Redo" title="Redo (⇧⌘Z)" icon={<Redo2 size={16} />} disabled={!canRedo || busy} onClick={() => travelEdit("redo")} />
      <Button size="sm" disabled={busy} onClick={() => setDialog("versions")} leftIcon={<History size={14} />}>Restore points</Button>
      <Button size="sm" disabled={busy} aria-haspopup="menu" aria-expanded={Boolean(addMenu)} leftIcon={<Plus size={14} />} rightIcon={<ChevronDown size={14} />}
        onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); setAddMenu({ x: box.left, y: box.bottom + 4 }); }}>Add step</Button>
      <ContextMenu open={Boolean(addMenu)} x={addMenu?.x ?? 0} y={addMenu?.y ?? 0} ariaLabel="Add step" onClose={() => setAddMenu(undefined)} items={[
        ...placeSteps(undefined),
        { id: "video", label: "From a video…", icon: <Film size={14} />, onSelect: () => setDialog("video") },
      ]} />
      {selected && <Button size="sm" disabled={busy} onClick={() => setDialog("find")} leftIcon={<Search size={14} />}>Find and replace</Button>}
      <Button size="sm" disabled={busy} onClick={() => setDialog("translations")} leftIcon={<Languages size={14} />}>Translations</Button>
      {languages.length > 1 && <label className="tk-capture-language">Preview and export in<Select size="sm" value={language} onChange={(event) => setLanguage(event.target.value)}>
        {languages.map((tag) => <option key={tag} value={tag}>{languageName(tag, "en")}</option>)}</Select></label>}
    </div>}
    {capture && dialog === "translations" && <Translations capture={capture} language={language} onLanguage={setLanguage} onChange={change} onClose={() => setDialog(undefined)}
      onPreview={() => { setDialog(undefined); stopPicking(); setScreenshotPreview(false); setPreviewAt("step"); setMode("preview"); }} />}
    {capture && results && dialog === "results" && <LearnerResults capture={capture} results={results} added={addedRuns.length} onClose={() => setDialog(undefined)}
      onOffer={(offer) => { const { resultsFile: _offered, ...rest } = capture; change({ ...rest, ...(offer ? { resultsFile: true } : {}), updatedAt: new Date().toISOString() }); }}
      onAdd={async (runs) => { await saveCaptureRuns(runs); setAddedRuns(await listCaptureRuns(capture.id)); }}
      onClear={async () => { await clearCaptureRuns(capture.id); setAddedRuns([]); }} />}
    {capture && dialog === "versions" && <RestorePoints captureId={capture.id} onClose={() => setDialog(undefined)} onRestore={async (point) => {
      const before = captureRef.current;
      if (!before || point.captureId !== before.id) throw new Error("This restore point belongs to another recording.");
      const next = { ...point.capture, updatedAt: new Date().toISOString() };
      await checkpointedChange(before, next, "Before restoring a version");
      if (!next.steps.some((step) => step.id === selectedId)) setSelectedId(next.steps[0]?.id ?? "");
      setPicking(false); setAppearanceSelection(undefined); setDialog(undefined); setMessage("Version restored.");
    }} />}
    {capture && selected && dialog === "find" && <FindReplace capture={capture} currentStepId={selected.id} onClose={() => setDialog(undefined)} onApply={async (before, edits) => {
      await checkpointedChange(before, applyCaptureTextBatch(before, edits), "Before find and replace");
      setView("interface"); setPicking(false); setAppearanceSelection(undefined); setDialog(undefined); setMessage(`${edits.length} text matches updated.`);
    }} />}
    {error && <div className="tk-capture-alert" role="alert"><span>{error}</span><IconButton aria-label="Dismiss error" icon={<X size={15} />} onClick={() => setError("")} /></div>}
    {recovery && <div className="tk-capture-recovery"><div><strong>Saved edits are available</strong><span>{recovery.title} · {recovery.steps.length} steps</span></div>
      <Button size="sm" variant="primary" onClick={() => replace(recovery)}>Resume saved edits</Button><Button size="sm" variant="ghost" onClick={() => setRecovery(null)}>Dismiss</Button></div>}
    {!capture ? <div className="tk-capture-welcome">
      <div className="tk-capture-welcome-art"><LayoutTemplate size={50} /><span><MousePointer2 size={24} /></span></div>
      <span className="tk-capture-eyebrow">Real interfaces. Your story.</span><h1>Make the next click<br />a little clearer.</h1>
      <p>Import a captured website or paste a written procedure, shape the steps, and share a tutorial people can explore.</p>
      <div className="tk-capture-welcome-actions">
        <Button size="lg" variant="primary" disabled={busy} onClick={() => fileInput.current?.click()} leftIcon={<Upload size={17} />}>Import a recording</Button>
        <Button size="lg" onClick={() => setDialog("lesson")} leftIcon={<FileText size={17} />}>Write a lesson</Button>
        <Button size="lg" onClick={() => setDialog("video")} leftIcon={<Film size={17} />}>Start from a video</Button>
        <Button size="lg" onClick={() => replace(createCaptureStudioSample())}>Try a sample</Button>
      </div>
      <span className="tk-capture-drop-hint">Drop a .tourkit, ZIP or JSON recording anywhere</span>
      <div className="tk-capture-welcome-features"><span><Scan size={17} />Element-based targets</span><span><ImageIcon size={17} />Screenshots included</span><span><FileDown size={17} />Portable output</span></div>
    </div>
      : mode === "preview" ? <div className="tk-capture-preview">
        <div className="tk-capture-preview-toolbar">
          <Button size="sm" onClick={() => setMode("edit")} leftIcon={<ArrowLeft size={14} />}>Back to editing</Button>
          {hasScreenshotWalkthrough && <SegmentedControl label="Walkthrough mode" value={screenshotPreview ? "screenshot" : "interface"} onChange={(next) => setScreenshotPreview(next === "screenshot")}
            options={[{ value: "interface", label: "Interface walkthrough" }, { value: "screenshot", label: "Screenshot walkthrough" }]} />}
          <SegmentedControl label="Preview size" value={phonePreview ? "phone" : "captured"} onChange={(next) => setPhonePreview(next === "phone")}
            options={[{ value: "captured", label: "Captured size" }, { value: "phone", label: "Phone · 390 px" }]} />
          {chosenStep !== firstStep && <SegmentedControl label="Start at" value={previewAt} onChange={(next) => { setPreviewAt(next); setPreviews(previews + 1); }}
            options={[{ value: "step", label: `Step ${capture.steps.indexOf(chosenStep!) + 1}` }, { value: "start", label: "Beginning" }]} />}
          <Button size="sm" onClick={() => setPreviews(previews + 1)} leftIcon={<RotateCcw size={14} />}>Play again</Button>
        </div>
        {!screenshotPreview && previewStep && previewStep !== firstStep && !canResumeCaptureAt(capture, previewStep.id) && <p className="tk-capture-preview-note" role="note">Earlier steps ask for something this lesson uses later. It is empty when you start here. Start at the beginning to fill it in.</p>}
        {screenshotPreview && hasScreenshotWalkthrough
          ? <ScreenshotWalkthroughPlayer key={`${previews}:${previewAt}`} lesson={createScreenshotWalkthrough(capture, language)} initialStepId={previewStep?.id} className={phonePreview ? "is-phone-preview" : ""} />
          : <BrowserCapturePlayer key={`${capture.id}:${capture.updatedAt}:${phonePreview}:${previews}`} capture={capture} language={language} initialStepId={previewStep?.id} viewport={phonePreview && !capture.steps.every((step) => step.scene || step.disabled) ? phoneViewport : undefined} className={phonePreview ? "is-phone-preview" : ""} />}
      </div>
      : <>
        {analyzing && selected && <ReconstructionEditor imageFromFile={imageFromFile} capture={capture} selected={selectedIndex} close={()=>setAnalyzing(false)} apply={next=>{change(next);setAnalyzing(false);setMessage("Applied practice changes. Preview both paths before sharing.");}} />}
        <div className="tk-capture-project-bar">
          <div className="tk-capture-title-wrap"><label htmlFor="tk-capture-title">Tutorial title</label>
            <input id="tk-capture-title" value={capture.title} maxLength={200} onChange={(event) => change({ ...capture, title: event.target.value, updatedAt: new Date().toISOString() }, "tutorial-title")} /></div>
          <div className="tk-capture-project-meta">
            {selected && <Button size="sm" onClick={() => setAnalyzing(true)}>Analyze and reconstruct</Button>}
            <span className={`tk-capture-badge${capture.privacy.mode === "reviewed" ? " is-reviewed" : ""}`}>{capture.privacy.mode === "reviewed" ? <Check size={12} /> : <CircleHelp size={12} />}{capture.privacy.mode === "reviewed" ? "Data reviewed" : capture.privacy.mode === "masked" ? "Masked capture · review needed" : "Data review needed"}</span>
            <Button size="sm" variant="ghost" aria-expanded={showWarnings} onClick={() => setShowWarnings(!showWarnings)}>{capture.warnings.length} capture notes</Button>
          </div>
        </div>
        {showWarnings && <div className="tk-capture-notes"><strong>Capture notes</strong>{capture.warnings.length ? <ul>{capture.warnings.map((warning, index) => <li key={`${warning.code}:${index}`}>{warning.message}</li>)}</ul> : <p>No capture warnings were reported. Preview the tutorial to check its appearance and behavior.</p>}{capture.privacy.notes && <p>{capture.privacy.notes}</p>}</div>}
        <div className="tk-capture-workspace">
          <aside className="tk-capture-step-rail"><div className="tk-capture-panel-heading"><span><PanelLeft size={14} />Steps</span><span>{capture.steps.length}</span></div>
            <ol>{capture.steps.map((step, index) => <li key={step.id}><button type="button" className={`tk-capture-step-tile${step.id === selected?.id ? " is-selected" : ""}${step.disabled ? " is-disabled" : ""}`} onClick={() => selectStep(index)} aria-current={step.id === selected?.id ? "step" : undefined}>
              <div className="tk-capture-step-thumbnail">{step.screenshot ? <img src={step.screenshot.dataUrl} alt="" /> : <div className="tk-capture-thumb-placeholder"><div /><div /><div /></div>}<span>{index + 1}</span></div>
              <div className="tk-capture-step-tile-copy"><strong>{step.title || "Untitled step"}</strong><span>{step.clip ? <Film size={13} /> : <ActionGlyph action={step.action} />}{step.disabled ? "Hidden" : step.clip ? clipLabel(step.clip) : step.action === "continue" ? "Continue" : captureTargetLabel(step.target)}</span></div>
            </button></li>)}</ol>
          </aside>
          <section className="tk-capture-main-stage">
            <div className="tk-capture-stage-toolbar">
              <SegmentedControl label="Stage view" value={view} onChange={(next) => { setView(next); if (next !== "interface") { setPicking(false); setAppearanceSelection(undefined); } }}
                options={[{ value: "interface", label: "Interface", icon: <LayoutTemplate size={14} /> }, { value: "screenshot", label: "Screenshot", icon: <ImageIcon size={14} /> }, { value: "map", label: "Path map", icon: <Waypoints size={14} /> }]} />
              {view === "interface" && selected && !selected.scene && <Button size="sm" variant={picking === "appearance" ? "primary" : "secondary"} aria-pressed={picking === "appearance"} onClick={() => pick("appearance")} leftIcon={<SquarePen size={14} />}>Edit elements</Button>}
              <span className="tk-capture-dimensions">{capture.viewport.width} × {capture.viewport.height}</span>
              <IconButton aria-label="Reset practice values" title="Reset practice values" icon={<RotateCcw size={15} />} onClick={() => { replay.current?.reset(); setVariables({}); setMessage("Practice values reset."); }} />
            </div>
            {view === "interface" && missingAssets && <p className="tk-capture-asset-note">Some source assets may be missing from the interface.{selected?.screenshot && " The saved screenshot shows the captured appearance."}</p>}
            <div className={view === "interface" ? "tk-capture-live-stage" : "tk-capture-live-stage is-hidden"}><CaptureReplaySurface ref={replay} capture={stage ?? capture} stepIndex={selectedIndex} picking={Boolean(picking)} onPickElement={picking ? chooseElement : undefined} editor={canvasEditor} onStepChange={selectStep} onVariablesChange={setVariables} onWarning={(notice) => { if (view === "interface") setMessage(notice); }} /></div>
            {view === "map" && <Suspense fallback={null}><PathMapView capture={capture} selectedId={selected?.id} onSelect={setSelectedId} onConnect={connect} onInsert={insertOnLine} results={results} onResults={() => setDialog("results")}
              onPreview={(id) => { setSelectedId(id); preview(); }} /></Suspense>}
            {view === "screenshot" && selected && <ScreenshotEditor key={selected.id} capture={capture} step={selected} onAttach={() => screenshotInput.current?.click()} onChange={(screenshotGuide) => patch({ screenshotGuide })}
              onEditImage={(frameId, original, image, crop) => {
                const current = captureRef.current;
                if (current?.id !== capture.id) throw new Error("The recording changed while editing the screenshot.");
                change(saveScreenshotMarkup(current, frameId, original, image, crop));
                setMessage("Screenshot edits saved.");
              }} />}
            {selected && <div className="tk-capture-stage-step-card"><div className="tk-capture-step-number">{selectedIndex + 1}</div>
              <div><span className="tk-capture-eyebrow">{selected.scene ? { reading: "Text step", question: "Question", feedback: "Feedback" }[selected.scene.kind] : selected.action === "continue" ? "Reading step" : "Captured action"}</span><h2>{selected.title}</h2><p>{selected.instruction || "Add an instruction in the step panel."}</p></div>
              <div className="tk-capture-stage-step-nav">
                <IconButton size="md" variant="secondary" aria-label="Previous captured step" icon={<ArrowLeft size={16} />} disabled={selectedIndex === 0} onClick={() => selectStep(selectedIndex - 1)} />
                <IconButton size="md" variant="secondary" aria-label="Next captured step" icon={<ArrowRight size={16} />} disabled={selectedIndex >= capture.steps.length - 1} onClick={() => selectStep(selectedIndex + 1)} />
              </div></div>}
            {Object.keys(variables).length > 0 && <div className="tk-capture-variable-note">{Object.keys(variables).length} practice input{Object.keys(variables).length === 1 ? "" : "s"} kept in this session. Reset clears them.</div>}
          </section>
          {selected && <aside ref={inspector} className="tk-capture-inspector">
            <div className="tk-capture-panel-heading"><span><SquarePen size={14} />Step {selectedIndex + 1}</span><div className="tk-capture-order-buttons">
              <IconButton aria-label="Move step earlier" title="Move step earlier" icon={<ArrowUp size={14} />} disabled={selectedIndex === 0} onClick={() => change(moveCaptureStep(capture, selected.id, -1))} />
              <IconButton aria-label="Move step later" title="Move step later" icon={<ArrowDown size={14} />} disabled={selectedIndex === capture.steps.length - 1} onClick={() => change(moveCaptureStep(capture, selected.id, 1))} />
              <IconButton aria-label="Duplicate step" title="Duplicate step" icon={<Copy size={14} />} onClick={() => { const next = duplicateCaptureStep(capture, selected.id); showNewStep(next.capture, next.id, "Step duplicated."); }} />
              <IconButton aria-label="Delete step" title="Delete step" icon={<Trash2 size={14} />} disabled={capture.steps.length === 1} onClick={() => { const next = removeCaptureStep(capture, selected.id); change(next); setSelectedId(next.steps[Math.min(selectedIndex, next.steps.length - 1)]!.id); }} />
            </div></div>
            <div className="tk-capture-inspector-section">
              <div className="tk-capture-field"><label htmlFor="tk-step-title">Step title</label>
                <Input ref={titleInput} size="sm" id="tk-step-title" value={selected.title} maxLength={200} onChange={(event) => patch({ title: event.target.value }, "step-title")} /></div>
              <div className="tk-capture-field"><label htmlFor="tk-step-instruction">{selected.scene ? "Text on the page" : "What should the learner do?"}</label>
                <Textarea size="sm" id="tk-step-instruction" rows={5} value={selected.instruction} maxLength={4000} placeholder={selected.scene ? "Explain this step, or set up the question." : "Describe the next action in a sentence or two."} onChange={(event) => patch({ instruction: event.target.value }, "step-instruction")} /></div>
              {selected.scene ? <>
                <div className="tk-capture-field"><label htmlFor="tk-step-kind">Step type</label>
                  <Select size="sm" id="tk-step-kind" value={selected.scene.kind} onChange={(event) => changeSceneKind(event.target.value as "reading" | "question" | "feedback")}>
                    <option value="reading">Text to read</option><option value="question">Question</option><option value="feedback">Feedback on an answer</option>
                  </Select></div>
                <label className="tk-capture-field">Header color for all written steps
                  <input type="color" className="tk-capture-color" value={selected.scene.accent ?? SCENE_ACCENT} onChange={(event) => { const accent = event.target.value; change({ ...capture, updatedAt: new Date().toISOString(), steps: capture.steps.map((step) => step.scene ? { ...step, scene: { ...step.scene, accent } } : step) }, "scene-accent"); }} /></label>
              </> : <div className="tk-capture-field"><label htmlFor="tk-step-action">Advance after</label>
                <Select size="sm" id="tk-step-action" value={selected.action} onChange={(event) => patch({ action: event.target.value as BrowserCaptureStep["action"], key: event.target.value === "key" ? "Enter" : undefined })}>
                  <option value="click">Clicking the target</option><option value="input">Entering a value</option><option value="change">Changing the target</option><option value="key">Pressing a key</option>
                  <option value="scroll">Scrolling</option><option value="navigate">Recorded navigation</option><option value="continue">Selecting Next</option>
                </Select></div>}
              {selected.action === "key" && <label className="tk-capture-field">Key<Select size="sm" value={selected.key} onChange={(event) => patch({ key: event.target.value })}>
                {["Enter", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab", " "].map((key) => <option key={key} value={key}>{key === " " ? "Space" : key}</option>)}
              </Select></label>}
              <label className={CHECKBOX_ROW}><Checkbox checked={!selected.disabled} disabled={!selected.disabled && capture.steps.filter((step) => !step.disabled).length === 1} onChange={(event) => patch({ disabled: !event.target.checked })} />Include in published tutorial</label>
              {selected.action !== "continue" && <label className={CHECKBOX_ROW}><Checkbox checked={Boolean(selected.scored)} onChange={(event) => patch({ scored: event.target.checked || undefined })} />Score the first try{selected.scene ? "" : ", without a highlight"}</label>}
            </div>
            <ClipEditor key={`clip-${selected.id}`} capture={capture} step={selected} busy={busy} patch={patch} onChooseVideo={(file) => void run(async () => {
              const media = await readVideo(file);
              const current = captureRef.current;
              if (current?.id !== capture.id || !current.steps.some((step) => step.id === selected.id)) throw new Error("The step changed while the video was loading.");
              const next: BrowserCapturePackage = { ...updateCaptureStep(current, selected.id, { clip: { mediaId: media.id, startMs: 0, endMs: media.durationMs } }), media: [...withoutUnusedMedia(current).media ?? [], media], privacy: { ...current.privacy, mode: "unreviewed" } };
              // Say that the lesson is too large now, not when it is saved.
              parseBrowserCapture(next);
              change(next);
              setMessage("Video added to this step.");
            })} />
            <StepRoutes capture={capture} step={selected} patch={patch} results={results?.steps.get(selected.id)} onNewFeedback={addFeedback} />
            {!selected.scene && <div className="tk-capture-inspector-section">
              <div className="tk-capture-section-title">Element target</div>
              <div className="tk-capture-target-label"><MousePointer2 size={14} /><span>{captureTargetLabel(selected.target)}</span></div>
              <Button size="sm" fullWidth variant={picking === "target" ? "primary" : "secondary"} onClick={() => pick("target")} leftIcon={picking === "target" ? <X size={14} /> : <Scan size={14} />}>{picking === "target" ? "Cancel selection" : selected.target ? "Change target" : "Choose target"}</Button>
              <p className="tk-capture-help">The highlight follows the actual element as the captured page scrolls.</p>
              <details className="tk-capture-detail"><summary>Edit captured text</summary>
                <div className="tk-capture-field"><label htmlFor="tk-target-text">Replacement text</label>
                  <Textarea size="sm" id="tk-target-text" value={targetText} rows={2} onChange={(event) => setTargetText(event.target.value)} placeholder="Select a text-only element or input" /></div>
                <Button size="sm" fullWidth disabled={!selected.target} onClick={editTargetText}>Apply to captured interface</Button>
                <p className="tk-capture-help">Updates the recorded DOM for this document. Screenshots and other copies of the text need separate review.</p>
              </details>
              {canvasEditor && canEditAcrossPage && <label className="tk-capture-field">Apply element edit to
                <Select size="sm" value={appearanceScope} onChange={(event) => setAppearanceScope(event.target.value === "page" ? "page" : "step")}>
                  <option value="step">This step</option><option value="page">Every step on this captured page</option>
                </Select>
              </label>}
              {capture.steps.length > 1 && <CheckpointPicker key={selected.id} steps={capture.steps} stepId={selected.id} busy={busy} onReplace={(id) => {
                void run(async () => {
                  await checkpointedChange(capture, replaceCaptureCheckpoint(capture, selected.id, id), "Before replacing a checkpoint");
                  setAppearanceSelection(undefined); setPicking(false); setMessage("Recorded checkpoint replaced.");
                });
              }} />}
            </div>}
            <div className="tk-capture-inspector-section">
              <div className="tk-capture-section-title">Screenshot</div>
              {selected.screenshot ? <>
                <div><button type="button" className="tk-capture-screenshot-thumbnail" onClick={() => setView("screenshot")}><img src={selected.screenshot.dataUrl} alt={selected.screenshot.alt} /></button>
                  <div className="tk-capture-screenshot-meta"><span>{selected.screenshot.width} × {selected.screenshot.height}</span><span>{selected.screenshot.provenance?.reviewedAt ? "Reviewed" : "Needs review"}</span></div></div>
                <div className="tk-capture-field"><label htmlFor="tk-screenshot-alt">Image description</label>
                  <Input size="sm" id="tk-screenshot-alt" value={selected.screenshot.alt} maxLength={500} onChange={(event) => patch({ screenshot: { ...selected.screenshot!, alt: event.target.value } }, "screenshot-alt")} /></div>
                <div className="tk-capture-field"><label htmlFor="tk-screenshot-caption">Caption (optional)</label>
                  <Input size="sm" id="tk-screenshot-caption" value={selected.screenshot.caption ?? ""} maxLength={500} onChange={(event) => {
                    const { caption: _caption, ...screenshot } = selected.screenshot!;
                    const caption = event.target.value;
                    patch({ screenshot: caption ? { ...screenshot, caption } : screenshot }, "screenshot-caption");
                  }} /></div>
                <div className="tk-capture-inline-actions">
                  <Button size="sm" onClick={() => screenshotInput.current?.click()}>Replace</Button>
                  <Button size="sm" leftIcon={<Check size={13} />} onClick={() => patch({ screenshot: { ...selected.screenshot!, provenance: { engine: selected.screenshot!.provenance?.engine ?? "import", capturedAt: selected.screenshot!.provenance?.capturedAt ?? capture.createdAt, ...selected.screenshot!.provenance, reviewedAt: new Date().toISOString() } } })}>Reviewed</Button>
                </div>
              </> : <>
                <p className="tk-capture-help">Attach a PNG for the reading guide, or keep this step as an interface-only capture.</p>
                <Button size="sm" fullWidth onClick={() => screenshotInput.current?.click()} leftIcon={<Upload size={14} />}>Attach screenshot</Button>
              </>}
            </div>
            <PracticeEditor key={capture.id + selected.id} capture={capture} step={selected} patch={patch} change={change} select={choose} surface={() => replay.current} run={run} />
          </aside>}
        </div>
      </>}
    <footer className="tk-capture-status" role="status"><span className="tk-capture-status-dot" />{busy ? "Working…" : message || "Import a recording to begin."}<span className="tk-capture-status-end">{capture ? storageStatus : "Tourkit Capture"}</span></footer>
  </div>;
}
