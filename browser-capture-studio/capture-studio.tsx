"use client";

import { useEffect, useRef, useState, type ChangeEvent, type ReactElement } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, CircleHelp, FileDown, FileText, History, Image as ImageIcon, LayoutTemplate, MousePointer2, PanelLeft, Play, Redo2, RotateCcw, Scan, Search, SquarePen, Trash2, Undo2, Upload, X } from "lucide-react";
import { exportBrowserCaptureZip, importBrowserCapture, parseBrowserCapture } from "../browser-capture";
import type { BrowserCapturePackage, BrowserCaptureStep, BrowserCaptureTarget } from "../browser-capture/types";
import { createScreenshotWalkthrough, screenshotFrameForStep } from "../browser-capture/screenshot-walkthrough";
import type { TutorialScreenshot } from "../core/screenshot";
import { applyCaptureTextBatch, captureFileName, captureTargetLabel, downloadCaptureFile, moveCaptureStep, removeCaptureStep, replaceCaptureCheckpoint, replaceCaptureTargetText, saveCaptureElementEdit, updateCaptureStep } from "./model";
import { captureReadingMarkdown, exportCaptureReadingGuide } from "./reading-export";
import { createCaptureStudioSample } from "./sample";
import { CaptureReplaySurface, type CaptureReplaySurfaceHandle } from "./replay-surface";
import { ReconstructionEditor } from "./reconstruction-editor";
import { PracticeEditor } from "./practice-editor";
import { BrowserCapturePlayer } from "./player";
import { ScreenshotEditor } from "./screenshot-editor";
import { ScreenshotWalkthroughPlayer } from "./screenshot-player";
import { CheckpointPicker } from "./checkpoint-picker";
import { ElementAppearance, type AppearanceSelection } from "./element-appearance";
import { readCaptureStudioDraft, saveCaptureRestorePoint, saveCaptureStudioDraft } from "./storage";
import { useCaptureEditHistory } from "./edit-history";
import { FindReplace } from "./find-replace";
import { RestorePoints } from "./restore-points";
import { saveScreenshotMarkup } from "./screenshot-edits";
import "./capture-studio.css";

export interface CaptureStudioProps {
  initialCapture?: BrowserCapturePackage;
  onCaptureChange?: (capture: BrowserCapturePackage) => void;
  exportInteractive?: (capture: BrowserCapturePackage, mode?: "interface" | "screenshot") => Promise<Blob>;
  exportGuide?: (capture: BrowserCapturePackage, format: "html" | "docx" | "pdf") => Promise<Blob>;
  className?: string;
}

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

function ActionGlyph({ action }: { action: BrowserCaptureStep["action"] }): ReactElement {
  return action === "input" || action === "change" ? <SquarePen size={13} /> : action === "continue" ? <FileText size={13} /> : <MousePointer2 size={13} />;
}

export function CaptureStudio({ initialCapture, onCaptureChange, exportInteractive, exportGuide = exportCaptureReadingGuide, className = "" }: CaptureStudioProps): ReactElement {
  const source = useRef(initialCapture);
  const { capture, current: captureRef, change, reset: resetHistory, travel, canUndo, canRedo } = useCaptureEditHistory(() => initialCapture ? parseBrowserCapture(initialCapture) : null, onCaptureChange);
  const [selectedId, setSelectedId] = useState(initialCapture?.steps[0]?.id ?? "");
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [phonePreview, setPhonePreview] = useState(false);
  const [screenshotPreview, setScreenshotPreview] = useState(false);
  const [view, setView] = useState<"interface" | "screenshot">("interface");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(() => capture ? `Opened ${capture.steps.length} captured steps.` : "");
  const [error, setError] = useState("");
  const [picking, setPicking] = useState<"target" | "appearance" | "control" | false>(false);
  const chosen = useRef<(target: BrowserCaptureTarget) => void>(null);
  const [appearanceSelection, setAppearanceSelection] = useState<AppearanceSelection>();
  const [appearanceScope, setAppearanceScope] = useState<"step" | "page">("step");
  const stopPicking = () => { setPicking(false); setAppearanceSelection(undefined); };
  const [dialog, setDialog] = useState<"find" | "versions">();
  const [targetText, setTargetText] = useState("");
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [showExport, setShowExport] = useState(false);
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
    setBusy(true); setError(""); setShowExport(false);
    try { await operation(); } catch (caught) { setError(caught instanceof Error ? caught.message : "The operation could not be completed."); }
    finally { setBusy(false); }
  };
  const openFile = (file?: File) => { if (file) void run(async () => replace(await importBrowserCapture(file))); };
  const patch = (partial: Partial<BrowserCaptureStep>, group?: string) => {
    if (captureRef.current && selected) change(updateCaptureStep(captureRef.current, selected.id, partial), group ? `${selected.id}:${group}` : undefined);
  };
  const savePackage = () => { if (capture) void run(async () => { const saved = parseBrowserCapture(capture); downloadCaptureFile(await exportBrowserCaptureZip(saved), captureFileName(saved.title, ".tourkit")); setMessage("Editable package saved. Import it to continue editing."); }); };
  const downloadGuide = (format: "html" | "docx" | "pdf") => {
    if (!capture) return;
    void run(async () => {
      const blob = await exportGuide(parseBrowserCapture(capture), format);
      downloadCaptureFile(blob, captureFileName(capture.title, `-guide.${format}`));
      setMessage("Reading guide exported.");
    });
  };
  const downloadInteractive = (exportMode: "interface" | "screenshot") => {
    if (!capture || !exportInteractive) return;
    void run(async () => {
      const suffix = exportMode === "screenshot" ? "-screenshots.html" : ".html";
      downloadCaptureFile(await exportInteractive(capture, exportMode), captureFileName(capture.title, suffix));
      setMessage(exportMode === "screenshot" ? "Offline screenshot walkthrough exported." : "Standalone interactive tutorial exported.");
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
  const previewStep = capture?.steps.find((step, index) => index >= selectedIndex && !step.disabled) ?? capture?.steps.findLast((step) => !step.disabled);
  const canEditAcrossPage = Boolean(appearanceSelection && (appearanceSelection.target.documentId || capture?.pages?.length === 1 ||
    (capture?.events.filter((event) => event.type === 4).length ?? 0) <= 1));
  const canvasEditor = capture && selected && picking === "appearance" && appearanceSelection ? {
    target: appearanceSelection.target,
    content: <div className="tk-capture-inline-editor">
      <div className="tk-capture-inline-editor-header"><strong>Edit element</strong>
        <button type="button" className="tk-capture-button is-icon" aria-label="Close element editor" onClick={() => setAppearanceSelection(undefined)}><X size={14} /></button>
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
      if (dialog || mode !== "edit" || !(event.metaKey || event.ctrlKey) || event.altKey ||
        (event.target as Element).closest("input,textarea,[contenteditable=true]")) return;
      const key = event.key.toLowerCase();
      if (key === "z" || key === "y") {
        event.preventDefault();
        travelEdit(key === "y" || event.shiftKey ? "redo" : "undo");
      }
    }}>
    <input ref={fileInput} type="file" accept=".tourkit,.zip,.json,application/zip,application/json" className="tk-capture-visually-hidden" aria-label="Import capture package" onChange={(event) => { openFile(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
    <input ref={screenshotInput} type="file" accept="image/png" className="tk-capture-visually-hidden" aria-label="Replace screenshot" onChange={snapshotUpload} />
    <header className="tk-capture-header">
      <div className="tk-capture-brand"><span className="tk-capture-logo"><MousePointer2 size={20} /></span><div><strong>TourKit <span>Capture Studio</span></strong><span className="tk-capture-subtitle">{capture ? `${capture.steps.length} steps · Editable capture` : "Turn a recorded interface into a tutorial"}</span></div></div>
      <div className="tk-capture-header-actions"><button className="tk-capture-button" disabled={busy} onClick={() => fileInput.current?.click()}><Upload size={15} /> Import</button>{capture && <><button className={`tk-capture-button${mode === "preview" ? " is-active" : ""}`} title={mode === "edit" ? "Preview from the selected step" : undefined} onClick={() => { if (mode === "edit") { setScreenshotPreview(Boolean(view === "screenshot" && hasScreenshotWalkthrough)); setPicking(false); setAppearanceSelection(undefined); } setMode(mode === "edit" ? "preview" : "edit"); }}>{mode === "edit" ? <Play size={15} /> : <SquarePen size={15} />}{mode === "edit" ? "Preview" : "Edit"}</button><button className="tk-capture-button is-primary" disabled={busy} onClick={savePackage}><FileDown size={15} />Save package</button><div className="tk-capture-export-wrap">
        <button className="tk-capture-button is-icon" aria-label="More export options" aria-expanded={showExport} disabled={busy} onClick={() => setShowExport(!showExport)}><ChevronDown size={17} /></button>
        {showExport && <div className="tk-capture-menu">
          <button onClick={() => downloadGuide("html")}>HTML reading guide</button>
          <button onClick={() => downloadGuide("docx")}>Word guide</button>
          <button onClick={() => downloadGuide("pdf")}>PDF guide</button>
          <button onClick={() => { downloadCaptureFile(new Blob([captureReadingMarkdown(capture)], { type: "text/markdown" }), captureFileName(capture.title, "-guide.md")); setShowExport(false); }}>Markdown guide</button>
          <button disabled={!exportInteractive} onClick={() => downloadInteractive("interface")}>Interactive HTML{!exportInteractive ? " (not configured)" : ""}</button>
          <button disabled={!exportInteractive || !hasScreenshotWalkthrough} onClick={() => downloadInteractive("screenshot")}>Screenshot walkthrough HTML</button>
        </div>}
      </div></>}</div>
    </header>
    {capture && mode === "edit" && <div className="tk-capture-history-bar" role="group" aria-label="Editing tools">
      <button type="button" className="tk-capture-button" disabled={!canUndo || busy} onClick={() => travelEdit("undo")}><Undo2 size={15} />Undo</button>
      <button type="button" className="tk-capture-button" disabled={!canRedo || busy} onClick={() => travelEdit("redo")}><Redo2 size={15} />Redo</button>
      <button type="button" className="tk-capture-button" disabled={busy} onClick={() => setDialog("versions")}><History size={15} />Restore points</button>
      {selected && <button type="button" className="tk-capture-button" disabled={busy} onClick={() => setDialog("find")}><Search size={15} />Find and replace</button>}
    </div>}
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
    {error && <div className="tk-capture-alert is-error" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><X size={15} /></button></div>}
    {recovery && <div className="tk-capture-recovery"><div><strong>Saved edits are available</strong><span>{recovery.title} · {recovery.steps.length} steps</span></div><button className="tk-capture-button" onClick={() => replace(recovery)}>Resume saved edits</button><button className="tk-capture-text-button" onClick={() => setRecovery(null)}>Dismiss</button></div>}
    {!capture ? <div className="tk-capture-welcome"><div className="tk-capture-welcome-art"><LayoutTemplate size={50} /><span><MousePointer2 size={24} /></span></div><span className="tk-capture-eyebrow">Real interfaces. Your story.</span><h1>Make the next click<br />a little clearer.</h1><p>Import a captured website, shape the steps, and share a tutorial people can explore.</p><div className="tk-capture-welcome-actions"><button className="tk-capture-button is-primary is-large" disabled={busy} onClick={() => fileInput.current?.click()}><Upload size={17} />Import a recording</button><button className="tk-capture-button is-large" onClick={() => replace(createCaptureStudioSample())}>Try a sample</button></div><span className="tk-capture-drop-hint">Drop a .tourkit, ZIP or JSON recording anywhere</span><div className="tk-capture-welcome-features"><span><Scan size={17} />Element-based targets</span><span><ImageIcon size={17} />Screenshots included</span><span><FileDown size={17} />Portable output</span></div></div>
      : mode === "preview" ? <div className="tk-capture-preview">
        <div className="tk-capture-preview-toolbar">
          <button className="tk-capture-button" onClick={() => setMode("edit")}><ArrowLeft size={15} />Back to editing</button>
          {hasScreenshotWalkthrough && <div className="tk-capture-segment" role="group" aria-label="Walkthrough mode">
            <button className={screenshotPreview ? "" : "is-selected"} aria-pressed={!screenshotPreview} onClick={() => setScreenshotPreview(false)}>Interface walkthrough</button>
            <button className={screenshotPreview ? "is-selected" : ""} aria-pressed={screenshotPreview} onClick={() => setScreenshotPreview(true)}>Screenshot walkthrough</button>
          </div>}
          <div className="tk-capture-segment" role="group" aria-label="Preview size">
            <button className={phonePreview ? "" : "is-selected"} aria-pressed={!phonePreview} onClick={() => setPhonePreview(false)}>Captured size</button>
            <button className={phonePreview ? "is-selected" : ""} aria-pressed={phonePreview} onClick={() => setPhonePreview(true)}>Phone · 390 px</button>
          </div>
        </div>
        {screenshotPreview && hasScreenshotWalkthrough
          ? <ScreenshotWalkthroughPlayer lesson={createScreenshotWalkthrough(capture)} initialStepId={previewStep?.id} className={phonePreview ? "is-phone-preview" : ""} />
          : <BrowserCapturePlayer key={`${capture.id}:${capture.updatedAt}:${phonePreview}`} capture={capture} initialStepId={previewStep?.id} viewport={phonePreview ? phoneViewport : undefined} className={phonePreview ? "is-phone-preview" : ""} />}
      </div>
      : <>
        {analyzing && selected && <ReconstructionEditor imageFromFile={imageFromFile} capture={capture} selected={selectedIndex} close={()=>setAnalyzing(false)} apply={next=>{change(next);setAnalyzing(false);setMessage("Applied practice changes. Preview both paths before sharing.");}} />}
        <div className="tk-capture-project-bar"><div className="tk-capture-title-wrap"><label htmlFor="tk-capture-title">Tutorial title</label><input id="tk-capture-title" value={capture.title} maxLength={200} onChange={(event) => change({ ...capture, title: event.target.value, updatedAt: new Date().toISOString() }, "tutorial-title")} /></div><div className="tk-capture-project-meta">{selected && <button className="tk-capture-button" onClick={()=>setAnalyzing(true)}>Analyze and reconstruct</button>}<span className={`tk-capture-badge ${capture.privacy.mode === "reviewed" ? "is-reviewed" : ""}`}>{capture.privacy.mode === "reviewed" ? <Check size={12} /> : <CircleHelp size={12} />}{capture.privacy.mode === "reviewed" ? "Data reviewed" : capture.privacy.mode === "masked" ? "Masked capture · review needed" : "Data review needed"}</span><button className="tk-capture-text-button" onClick={() => setShowWarnings(!showWarnings)}>{capture.warnings.length} capture notes</button></div></div>
        {showWarnings && <div className="tk-capture-notes"><strong>Capture notes</strong>{capture.warnings.length ? <ul>{capture.warnings.map((warning, index) => <li key={`${warning.code}:${index}`}>{warning.message}</li>)}</ul> : <p>No capture warnings were reported. Preview the tutorial to check its appearance and behavior.</p>}{capture.privacy.notes && <p>{capture.privacy.notes}</p>}</div>}
        <div className="tk-capture-workspace">
          <aside className="tk-capture-step-rail"><div className="tk-capture-panel-heading"><span><PanelLeft size={14} />Steps</span><span>{capture.steps.length}</span></div><ol>{capture.steps.map((step, index) => <li key={step.id}><button className={`tk-capture-step-tile${step.id === selected?.id ? " is-selected" : ""}${step.disabled ? " is-disabled" : ""}`} onClick={() => selectStep(index)} aria-current={step.id === selected?.id ? "step" : undefined}><div className="tk-capture-step-thumbnail">{step.screenshot ? <img src={step.screenshot.dataUrl} alt="" /> : <div className="tk-capture-thumb-placeholder"><div /><div /><div /></div>}<span>{index + 1}</span></div><div className="tk-capture-step-tile-copy"><strong>{step.title || "Untitled step"}</strong><span><ActionGlyph action={step.action} />{step.disabled ? "Hidden" : step.action === "continue" ? "Continue" : captureTargetLabel(step.target)}</span></div></button></li>)}</ol></aside>
          <section className="tk-capture-main-stage"><div className="tk-capture-stage-toolbar"><div className="tk-capture-segment"><button className={view === "interface" ? "is-selected" : ""} aria-pressed={view === "interface"} onClick={() => setView("interface")}><LayoutTemplate size={14} />Interface</button><button className={view === "screenshot" ? "is-selected" : ""} aria-pressed={view === "screenshot"} onClick={() => { setView("screenshot"); setPicking(false); setAppearanceSelection(undefined); }}><ImageIcon size={14} />Screenshot</button></div>{view === "interface" && selected && <button type="button" className="tk-capture-button" aria-pressed={picking === "appearance"} onClick={() => pick("appearance")}><SquarePen size={14} />Edit elements</button>}<span className="tk-capture-dimensions">{capture.viewport.width} × {capture.viewport.height}</span><button className="tk-capture-button is-icon is-quiet" aria-label="Reset practice values" onClick={() => { replay.current?.reset(); setVariables({}); setMessage("Practice values reset."); }}><RotateCcw size={15} /></button></div>
            {view === "interface" && missingAssets && <p className="tk-capture-asset-note">Some source assets may be missing from the interface.{selected?.screenshot && " The saved screenshot shows the captured appearance."}</p>}
            <div className={view === "interface" ? "tk-capture-live-stage" : "tk-capture-live-stage is-hidden"}><CaptureReplaySurface ref={replay} capture={capture} stepIndex={selectedIndex} picking={Boolean(picking)} onPickElement={picking ? chooseElement : undefined} editor={canvasEditor} onStepChange={selectStep} onVariablesChange={setVariables} onWarning={(notice) => setMessage(notice)} /></div>
            {view === "screenshot" && selected && <ScreenshotEditor key={selected.id} capture={capture} step={selected} onAttach={() => screenshotInput.current?.click()} onChange={(screenshotGuide) => patch({ screenshotGuide })}
              onEditImage={(frameId, original, image, crop) => {
                const current = captureRef.current;
                if (current?.id !== capture.id) throw new Error("The recording changed while editing the screenshot.");
                change(saveScreenshotMarkup(current, frameId, original, image, crop));
                setMessage("Screenshot edits saved.");
              }} />}
            {selected && <div className="tk-capture-stage-step-card"><div className="tk-capture-step-number">{selectedIndex + 1}</div><div><span className="tk-capture-eyebrow">{selected.action === "continue" ? "Reading step" : "Captured action"}</span><h2>{selected.title}</h2><p>{selected.instruction || "Add an instruction in the panel on the right."}</p></div><div className="tk-capture-stage-step-nav"><button className="tk-capture-button is-icon" aria-label="Previous captured step" disabled={selectedIndex === 0} onClick={() => selectStep(selectedIndex - 1)}><ArrowLeft size={16} /></button><button className="tk-capture-button is-icon" aria-label="Next captured step" disabled={selectedIndex >= capture.steps.length - 1} onClick={() => selectStep(selectedIndex + 1)}><ArrowRight size={16} /></button></div></div>}
            {Object.keys(variables).length > 0 && <div className="tk-capture-variable-note">{Object.keys(variables).length} practice input{Object.keys(variables).length === 1 ? "" : "s"} kept in this session. Reset clears them.</div>}
          </section>
          {selected && <aside className="tk-capture-inspector"><div className="tk-capture-panel-heading"><span><SquarePen size={14} />Step {selectedIndex + 1}</span><div className="tk-capture-order-buttons"><button aria-label="Move step earlier" disabled={selectedIndex === 0} onClick={() => change(moveCaptureStep(capture, selected.id, -1))}><ArrowUp size={14} /></button><button aria-label="Move step later" disabled={selectedIndex === capture.steps.length - 1} onClick={() => change(moveCaptureStep(capture, selected.id, 1))}><ArrowDown size={14} /></button><button aria-label="Delete step" disabled={capture.steps.length === 1} onClick={() => { const next = removeCaptureStep(capture, selected.id); change(next); setSelectedId(next.steps[Math.min(selectedIndex, next.steps.length - 1)]!.id); }}><Trash2 size={14} /></button></div></div>
            <div className="tk-capture-inspector-section"><label htmlFor="tk-step-title">Step title</label><input id="tk-step-title" value={selected.title} maxLength={200} onChange={(event) => patch({ title: event.target.value }, "step-title")} /><label htmlFor="tk-step-instruction">What should the learner do?</label><textarea id="tk-step-instruction" rows={5} value={selected.instruction} maxLength={4000} placeholder="Describe the next action in a sentence or two." onChange={(event) => patch({ instruction: event.target.value }, "step-instruction")} /><label htmlFor="tk-step-action">Advance after</label><select id="tk-step-action" value={selected.action} onChange={(event) => patch({ action: event.target.value as BrowserCaptureStep["action"], key: event.target.value === "key" ? "Enter" : undefined })}><option value="click">Clicking the target</option><option value="input">Entering a value</option><option value="change">Changing the target</option><option value="key">Pressing a key</option><option value="scroll">Scrolling</option><option value="navigate">Recorded navigation</option><option value="continue">Selecting Next</option></select>{selected.action === "key" && <label>Key<select value={selected.key} onChange={event => patch({ key: event.target.value })}>{["Enter","Escape","ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Tab"," "].map(key => <option key={key} value={key}>{key === " " ? "Space" : key}</option>)}</select></label>}<label className="tk-capture-checkbox-label"><input type="checkbox" checked={!selected.disabled} disabled={!selected.disabled && capture.steps.filter((step) => !step.disabled).length === 1} onChange={(event) => patch({ disabled: !event.target.checked })} />Include in published tutorial</label></div>
            <div className="tk-capture-inspector-section"><div className="tk-capture-section-title">Element target</div><div className="tk-capture-target-label"><MousePointer2 size={14} /><span>{captureTargetLabel(selected.target)}</span></div><button className={`tk-capture-button is-full${picking === "target" ? " is-active" : ""}`} onClick={() => pick("target")}>{picking === "target" ? <X size={14} /> : <Scan size={14} />}{picking === "target" ? "Cancel selection" : selected.target ? "Change target" : "Choose target"}</button><p className="tk-capture-help">The highlight follows the actual element as the captured page scrolls.</p><details className="tk-capture-detail"><summary>Edit captured text</summary><label htmlFor="tk-target-text">Replacement text</label><textarea id="tk-target-text" value={targetText} rows={2} onChange={(event) => setTargetText(event.target.value)} placeholder="Select a text-only element or input" /><button className="tk-capture-button is-full" disabled={!selected.target} onClick={editTargetText}>Apply to captured interface</button><p className="tk-capture-help">Updates the recorded DOM for this document. Screenshots and other copies of the text need separate review.</p></details></div>
            <div className="tk-capture-inspector-section">
              {canvasEditor && canEditAcrossPage && <label className="tk-capture-edit-scope">Apply element edit to
                <select value={appearanceScope} onChange={(event) => setAppearanceScope(event.target.value === "page" ? "page" : "step")}>
                  <option value="step">This step</option><option value="page">Every step on this captured page</option>
                </select>
              </label>}
              {capture.steps.length > 1 && <CheckpointPicker key={selected.id} steps={capture.steps} stepId={selected.id} busy={busy} onReplace={(id) => {
                void run(async () => {
                  await checkpointedChange(capture, replaceCaptureCheckpoint(capture, selected.id, id), "Before replacing a checkpoint");
                  setAppearanceSelection(undefined); setPicking(false); setMessage("Recorded checkpoint replaced.");
                });
              }} />}
            </div>
            <div className="tk-capture-inspector-section"><div className="tk-capture-section-title">Screenshot</div>{selected.screenshot ? <><button className="tk-capture-screenshot-thumbnail" onClick={() => setView("screenshot")}><img src={selected.screenshot.dataUrl} alt={selected.screenshot.alt} /></button><div className="tk-capture-screenshot-meta"><span>{selected.screenshot.width} × {selected.screenshot.height}</span><span>{selected.screenshot.provenance?.reviewedAt ? "Reviewed" : "Needs review"}</span></div><label htmlFor="tk-screenshot-alt">Image description</label><input id="tk-screenshot-alt" value={selected.screenshot.alt} maxLength={500} onChange={(event) => patch({ screenshot: { ...selected.screenshot!, alt: event.target.value } }, "screenshot-alt")} />
              <label htmlFor="tk-screenshot-caption">Caption (optional)</label>
              <input id="tk-screenshot-caption" value={selected.screenshot.caption ?? ""} maxLength={500}
                onChange={(event) => {
                  const { caption: _caption, ...screenshot } = selected.screenshot!;
                  const caption = event.target.value;
                  patch({ screenshot: caption ? { ...screenshot, caption } : screenshot }, "screenshot-caption");
                }} />
              <div className="tk-capture-inline-actions"><button className="tk-capture-button" onClick={() => screenshotInput.current?.click()}>Replace</button><button className="tk-capture-button" onClick={() => patch({ screenshot: { ...selected.screenshot!, provenance: { engine: selected.screenshot!.provenance?.engine ?? "import", capturedAt: selected.screenshot!.provenance?.capturedAt ?? capture.createdAt, ...selected.screenshot!.provenance, reviewedAt: new Date().toISOString() } } })}><Check size={13} />Reviewed</button></div></> : <><p className="tk-capture-help">Attach a PNG for the reading guide, or keep this step as an interface-only capture.</p><button className="tk-capture-button is-full" onClick={() => screenshotInput.current?.click()}><Upload size={14} />Attach screenshot</button></>}</div>
            <PracticeEditor key={capture.id + selected.id} capture={capture} step={selected} patch={patch} change={change} select={choose} surface={() => replay.current} run={run} />
          </aside>}
        </div>
      </>}
    <footer className="tk-capture-status" role="status"><span className="tk-capture-status-dot" />{busy ? "Working…" : message || "Import a recording to begin."}<span className="tk-capture-status-end">{capture ? storageStatus : "TourKit Capture"}</span></footer>
  </div>;
}
