"use client";

import { forwardRef, useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { createBrowserCaptureReplay } from "../browser-capture/replay";
import { sceneAnchor } from "../browser-capture/scene";
import type { CaptureMove } from "../browser-capture/results";
import type { BrowserCapturePackage, BrowserCaptureStep, BrowserCaptureTarget } from "../browser-capture/types";
import { HIGHLIGHT_RING_CLASS, HIGHLIGHT_RING_CSS, HIGHLIGHT_RING_PADDING as RING_PADDING, HIGHLIGHT_RING_STYLE } from "../shared/highlight-ring";
import { AnchoredCaptureCard, type CaptureAnchor } from "./anchored-card";
import { createStudioReplayer } from "./capture-engine";

type ReplayController = ReturnType<typeof createBrowserCaptureReplay>;

export interface CaptureReplaySurfaceHandle {
  next: () => void;
  back: () => void;
  retry: () => void;
  canGoBack: () => boolean;
  getDocument: () => Document | null;
  describe: (element: Element) => BrowserCaptureTarget | undefined;
  reset: () => void;
  seek: (index: number) => void;
  pick: (callback: (target: BrowserCaptureTarget, element: Element) => void) => void;
  cancelPick: () => void;
  getTargetElement: () => Element | null;
}

export interface CaptureReplaySurfaceProps {
  capture: BrowserCapturePackage;
  viewport?: Pick<BrowserCapturePackage["viewport"], "width" | "height">;
  stepIndex: number;
  autoAdvance?: boolean;
  /** Let the learner find the control: no ring, and no card beside it. */
  targetHidden?: boolean;
  picking?: boolean;
  onPickElement?: (target: BrowserCaptureTarget, element: Element) => void;
  editor?: { target: BrowserCaptureTarget; content: ReactNode };
  lesson?: ReactNode;
  onStepChange?: (index: number) => void;
  onVariablesChange?: (variables: Record<string, string>) => void;
  onWarning?: (message: string) => void;
  onReady?: () => void;
  onFiles?: (files: ReadonlyMap<string,string>) => void;
  onAttempt?: (step: BrowserCaptureStep, right: boolean) => void;
  onMove?: (move: CaptureMove) => void;
  onComplete?: () => void;
}

/** The instructions stay outside rrweb's script-disabled replay document. */
export const CaptureReplaySurface = forwardRef<CaptureReplaySurfaceHandle, CaptureReplaySurfaceProps>(function CaptureReplaySurface(
  { capture, viewport, stepIndex, autoAdvance = false, targetHidden = false, picking, onPickElement, editor, lesson, onStepChange, onVariablesChange, onWarning, onReady, onComplete, onFiles, onAttempt, onMove }, ref,
) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<ReplayController | null>(null);
  const callbacks = useRef({ onStepChange, onVariablesChange, onWarning, onReady, onComplete, onFiles, onAttempt, onMove, onPickElement, targetHidden, editorTarget: editor?.target });
  callbacks.current = { onStepChange, onVariablesChange, onWarning, onReady, onComplete, onFiles, onAttempt, onMove, onPickElement, targetHidden, editorTarget: editor?.target };
  const selectedRef = useRef(stepIndex);
  selectedRef.current = stepIndex;
  const ringRect = (controller: ReplayController) => callbacks.current.targetHidden ? null : controller.getTargetRect();
  // A tall recording may extend behind the instruction panel. Reveal each
  // new target once, then leave scrolling under the learner's control.
  function reveal(controller: ReplayController) {
    const view = viewportRef.current;
    const root = rootRef.current;
    if (!view || !root) return;
    const box = ringRect(controller);
    setRect(box ? { left: box.left, top: box.top, width: box.width, height: box.height } : null);
    if (!box) { view.scrollTop = 0; return; }
    const y = root.getBoundingClientRect().top - view.getBoundingClientRect().top + box.top;
    if (y < 8 || y + box.height + 8 > view.clientHeight) view.scrollTop += y + (box.height - view.clientHeight) / 2;
  }
  const [scale, setScale] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rect, setRect] = useState<CaptureAnchor | null>(null);
  const [placement, setPlacement] = useState<{ area: CaptureAnchor; anchor: CaptureAnchor | null }>();
  const { width, height } = viewport ?? capture.viewport;
  const fixedViewport = viewport !== undefined;
  // Copy edits need not recreate the replay engine; structural edits must.
  const replayKey = JSON.stringify([capture.manifest, capture.steps.map(({ title, instruction, screenshot, screenshotGuide, clip, ...behavior }) => behavior)]);

  useImperativeHandle(ref, () => ({
    next: () => { controllerRef.current?.next(); },
    back: () => { controllerRef.current?.back(); },
    retry: () => controllerRef.current?.retry(),
    canGoBack: () => controllerRef.current?.canGoBack() ?? false,
    getDocument: () => controllerRef.current?.getDocument() ?? null,
    describe: element => controllerRef.current?.pickTarget(element),
    reset: () => { controllerRef.current?.reset(); },
    seek: (index) => { controllerRef.current?.seekStep(index); },
    pick: (callback) => { controllerRef.current?.beginTargetPicking(callback); },
    cancelPick: () => { controllerRef.current?.endTargetPicking(); },
    getTargetElement: () => controllerRef.current?.getTargetElement() ?? null,
  }), []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setScale(Math.min(1, entry.contentRect.width / width));
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [width]);

  // Edits to the narrative leave the replay running. Timing, events and
  // assets below determine when to rebuild it. Playback mode updates separately.
  // The player shows clips itself, and the replay checks and copies all it is given.
  const replayOptions = useEffectEvent(() => ({ capture: withoutVideo(capture), autoAdvance }));
  useEffect(() => {
    const root = rootRef.current;
    const surface = surfaceRef.current;
    const viewportElement = viewportRef.current;
    if (!root || !surface || !viewportElement) return;
    let active = true;
    let readyForChanges = false;
    setLoading(true);
    setError(null);
    setRect(null);
    setPlacement(undefined);
    let controller: ReplayController;
    try {
      controller = createBrowserCaptureReplay({
        ...replayOptions(), root, viewport: fixedViewport ? { width, height } : undefined, editing: !callbacks.current.onComplete,
        onFiles: files => callbacks.current.onFiles?.(files),
        createReplayer: createStudioReplayer,
        onStepChange: (index) => { if (active && readyForChanges) { reveal(controller); draw(); callbacks.current.onStepChange?.(index); } },
        onAction: () => {
          if (active) callbacks.current.onVariablesChange?.(controller.getVariables());
        },
        onWarning: (warning) => { if (active) callbacks.current.onWarning?.(warning); },
        onAttempt: (step, right) => { if (active) callbacks.current.onAttempt?.(step, right); },
        onMove: (move) => { if (active) callbacks.current.onMove?.(move); },
        onComplete: () => { if (active) callbacks.current.onComplete?.(); },
      });
      controllerRef.current = controller;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "This recording could not be reconstructed.");
      setLoading(false);
      return;
    }
    void controller.ready.then(() => {
      if (!active) return;
      readyForChanges = true;
      if (controller.getCurrentIndex() !== selectedRef.current) controller.seekStep(selectedRef.current);
      reveal(controller);
      draw();
      setLoading(false);
      callbacks.current.onReady?.();
    }).catch((caught: unknown) => {
      if (!active) return;
      setError(caught instanceof Error ? caught.message : "The captured page did not load.");
      setLoading(false);
    });
    // Also called on each step change: a card left beside the previous target
    // could cover the next control and take its click.
    const draw = () => {
      if (!active) return;
      const target = callbacks.current.editorTarget;
      const box = target ? controller.getElementRect(target) : ringRect(controller);
      const current = controller.getCurrentStep();
      // A card beside the right answer would point it out.
      const beside = !target && current?.scene && !controller.isComplete() ? controller.getElementRect(sceneAnchor(current)) : box;
      const bounds = root.getBoundingClientRect();
      const parent = surface.getBoundingClientRect();
      const viewBox = viewportElement.getBoundingClientRect();
      const nextRect = box && { left: box.left, top: box.top, width: box.width, height: box.height };
      const nextPlacement = {
        area: { left: bounds.left - parent.left, top: Math.max(bounds.top, viewBox.top) - parent.top, width: bounds.width,
          height: Math.max(0, Math.min(viewBox.bottom, bounds.bottom) - Math.max(bounds.top, viewBox.top)) },
        anchor: beside && { left: bounds.left - parent.left + beside.left, top: bounds.top - parent.top + beside.top, width: beside.width, height: beside.height },
      };
      setRect((previous) => equalBox(previous, nextRect) ? previous : nextRect);
      setPlacement((previous) => previous && equalBox(previous.area, nextPlacement.area) && equalBox(previous.anchor, nextPlacement.anchor) ? previous : nextPlacement);
    };
    const timer = setInterval(draw, 160);
    viewportElement.addEventListener("scroll", draw, { passive: true });
    return () => {
      active = false;
      clearInterval(timer);
      viewportElement.removeEventListener("scroll", draw);
      controller.destroy();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, [capture.id, capture.events, capture.assets, capture.elementEdits, capture.textEdits, width, height, fixedViewport, replayKey]);

  useEffect(() => { controllerRef.current?.setAutoAdvance(autoAdvance); }, [autoAdvance]);
  useEffect(() => { if (!targetHidden && !loading && controllerRef.current) reveal(controllerRef.current); }, [targetHidden]);
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller || !onPickElement) return;
    controller.beginTargetPicking((target, element) => callbacks.current.onPickElement?.(target, element));
    return () => controller.endTargetPicking();
  }, [Boolean(onPickElement), capture.id, capture.events, capture.assets, capture.elementEdits, capture.textEdits, width, height, fixedViewport, replayKey]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    let active = true;
    void controller.ready.then(() => { if (active && controller.getCurrentIndex() !== stepIndex) controller.seekStep(stepIndex); }).catch(() => {});
    return () => { active = false; };
  }, [stepIndex]);

  return <div className="tk-capture-replay-surface" ref={surfaceRef}>
    <style>{HIGHLIGHT_RING_CSS}</style>
    <div className={`tk-capture-replay-viewport${picking ? " is-picking" : ""}`} ref={viewportRef}>
      <div className="tk-capture-replay-canvas" style={{ width: width * scale, height: height * scale }}>
        <div ref={rootRef} className="tk-capture-replay-root" style={{ width: "100%", height: height * scale }} />
        {rect && !loading && !error && <div className={`tk-capture-target-ring ${HIGHLIGHT_RING_CLASS}`} aria-hidden="true" style={{ ...HIGHLIGHT_RING_STYLE,
          left: rect.left - RING_PADDING, top: rect.top - RING_PADDING, width: rect.width + RING_PADDING * 2, height: rect.height + RING_PADDING * 2 }} />}
      </div>
      {loading && <div className="tk-capture-stage-message" role="status">Reconstructing the captured interface…</div>}
      {error && <div className="tk-capture-stage-message tk-capture-stage-error" role="alert"><strong>We could not open this screen</strong><p>{error}</p></div>}
      {picking && !editor && <div className="tk-capture-picking-hint">Select an element on the captured page</div>}
    </div>
    {(editor || lesson) && <AnchoredCaptureCard kind={editor ? "editor" : "lesson"} anchor={loading || error ? null : placement?.anchor}
      area={placement?.area ?? { left: 0, top: 0, width: 0, height: 0 }}>{editor?.content ?? lesson}</AnchoredCaptureCard>}
  </div>;
});

function withoutVideo({ media, ...capture }: BrowserCapturePackage): BrowserCapturePackage {
  return media ? { ...capture, steps: capture.steps.map(({ clip: _clip, ...step }) => step) } : capture;
}

function equalBox(left: CaptureAnchor | null, right: CaptureAnchor | null) {
  return left === right || Boolean(left && right && left.left === right.left && left.top === right.top && left.width === right.width && left.height === right.height);
}
