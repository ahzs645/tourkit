"use client";
import { useCallback, useEffect, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowDownToLine, ChevronLeft, ChevronRight, Pause, Play, Square, X } from "lucide-react";
import { topmostApplicationDialog } from "./anchor";
import type { TutorialDomPolicy } from "./dom-policy";
import { StepReference } from "./step-reference";
import type { TutorialHighlightStyle } from "../core/highlight";
import { TUTORIAL_SURFACE_CSS, TUTORIAL_SURFACE_PROPS } from "./surface";
import { useLatestRef } from "../shared/use-latest-ref";
import type { TutorialCardLayout } from "../core/schema";
import {
  DEFAULT_TUTORIAL_PLAYER_LABELS,
  formatTutorialLabel,
  type TutorialCardRenderProps,
  type TutorialInteraction,
  type TutorialMode,
  type TutorialPlayerAppearance,
  type TutorialPlayerLabels,
  type TutorialPlayerStatus,
  type TutorialSpotlightStyle,
  type TutorialStep,
} from "./types";
import { useTutorialStage } from "./use-tutorial-stage";

export interface TutorialOverlayProps {
  domPolicy?: TutorialDomPolicy;
  highlightStyle?: TutorialHighlightStyle;
  anchor: HTMLElement;
  step: TutorialStep;
  stepIndex: number;
  stepCount: number;
  tutorialTitle: string;
  mode: TutorialMode;
  spotlightStyle: TutorialSpotlightStyle;
  /** Card placement, size, and whether an arrow points at the anchor. */
  cardLayout?: TutorialCardLayout;
  /** `guided` confines pointer input to the ringed control. */
  interaction?: TutorialInteraction;
  /** Anchor id of the control that gets the ring; null rings the anchor itself. */
  targetId?: string | null;
  status: TutorialPlayerStatus;
  /** The anchor is temporarily unavailable because of a dialog or scrolling. */
  suspended: boolean;
  suspensionReason: "dialog" | "anchor-out-of-view" | "context" | null;
  onRestoreView?: () => void | Promise<void>;
  error?: string | null;
  /** Withhold the advance control until the learner completes the step. */
  gateAdvance: boolean;
  /**
   * The learner navigated back to a step they already finished: the card
   * offers Next instead of waiting for an outcome the workspace already holds.
   */
  revisiting?: boolean;
  /** The outcome held at entry; allow manual continuation instead of grading it again. */
  alreadyDone?: boolean;
  /** Final practice step reached its outcome; Finish ends the tutorial. */
  readyToFinish?: boolean;
  /** How long a gated step waits before revealing the "Done when …" hint. */
  hintDelayMs?: number;
  /** Highlight/popover transfer animation between steps; 0 renders synchronously. */
  transitionMs?: number;
  autoplayDurationMs: number | null;
  autoplayProgressActive: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onTogglePause: () => void;
  onStop: () => void;
  onNarrationComplete: () => void;
  /** Resolved card wording; defaults to Tourkit's English. */
  labels?: TutorialPlayerLabels;
  appearance?: TutorialPlayerAppearance;
  /** ArrowRight / ArrowLeft press the card's Next / Back while it offers them. */
  keyboardNavigation?: boolean;
  /** Host-drawn card contents; Tourkit keeps only the card's position. */
  renderCard?: (card: TutorialCardRenderProps) => ReactNode;
}

/**
 * driver.js owns the overlay, the spotlight cutout, and scrolling the anchor
 * into view. The instruction card is positioned by this component, not by
 * driver's popover: by default it attaches beside the highlighted control
 * (see card-placement.ts) so the instruction and the ring read as one thing
 * on a wide screen, and it never covers the control or the region the step
 * describes. Steps can still dock the card in the corner or centre it.
 *
 * Two of driver's defaults are deliberately reversed below: practice mode
 * grades outcomes, so every route through the UI must stay clickable — not
 * only the spotlighted element — and clicks must pass through the dimmed
 * area to the real controls underneath, as the previous overlay allowed.
 *
 * driver.css is deliberately not imported. Its `.driver-active * {
 * pointer-events: none }` can only be undone by another blanket rule, and
 * that one switches on everything a host hid with pointer-events: none: a
 * closed drawer's invisible backdrop then sits on top of the page and takes
 * every click. The rules Tourkit needs from it are copied here instead.
 */
const OVERLAY_CSS = `
.driver-layer { width: auto; max-width: none; height: auto; max-height: none; color: inherit; pointer-events: none; background: 0 0; border: 0; margin: 0; padding: 0; position: fixed; inset: 0; overflow: visible; }
.driver-layer::backdrop { display: none; }
.driver-active.driver-no-scroll { overflow: hidden; }
@keyframes animate-fade-in { 0% { opacity: 0; } to { opacity: 1; } }
.driver-fade .driver-overlay { animation: animate-fade-in var(--driver-animation-duration, .4s) ease-in-out; }
.driver-no-interaction, .driver-no-interaction * { pointer-events: none !important; }
.driver-active .driver-overlay { pointer-events: none !important; }
.driver-active .tourkit-pointer,
.driver-active .tourkit-pointer * { pointer-events: none !important; }
/* The cutout path carries an inline pointer-events: auto; !important beats it
   so clicks pass through the dim to the real controls underneath. */
.driver-active .driver-overlay path { pointer-events: none !important; }
.driver-overlay { z-index: 7900 !important; }

/* driver freezes the highlighted element's scrollable parent to keep its
   stage aligned, which locks panels like the palette mid-tutorial. The stage
   refreshes on scroll anyway, so scrolling stays allowed. */
.driver-active-element-parent-no-scroll { overflow: auto !important; }

/* Popups the learner opens outrank tutorial chrome: a step that asks for a
   menu choice must never cover that menu with its own card. Dialogs suspend
   the tutorial when they cover an outside anchor; modal-contained tutorial
   anchors remain active above their dialog. */
.driver-active > [role="menu"],
.driver-active > [data-radix-popper-content-wrapper] { z-index: 8100 !important; }


@keyframes tourkit-glow {
  0%, 100% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--tourkit-ring) 30%, transparent), 0 0 18px color-mix(in srgb, var(--tourkit-ring) 55%, transparent); }
  50% { box-shadow: 0 0 0 8px color-mix(in srgb, var(--tourkit-ring) 16%, transparent), 0 0 34px color-mix(in srgb, var(--tourkit-ring) 80%, transparent); }
}
@keyframes tourkit-read-progress { from { width: 0%; } to { width: 100%; } }

@media (prefers-reduced-motion: reduce) {
  .tourkit-ring { animation: none !important; transition: opacity 0ms !important; }
  .tourkit-surface, .tourkit-surface * { animation-iteration-count: 1 !important; transition: none !important; }
}
`;

/** Card dimensions per authored size. Widths cap at the viewport minus a margin. */
const CARD_METRICS = {
  compact: { centeredWidth: 360, width: 300, padding: 14, title: 16, titleMargin: "6px 0 0", body: 14, bodyMargin: "6px 0 0" },
  default: { centeredWidth: 440, width: 360, padding: 18, title: 22, titleMargin: "10px 0 0", body: 15, bodyMargin: "9px 0 0" },
  large: { centeredWidth: 600, width: 480, padding: 24, title: 29, titleMargin: "14px 0 0", body: 18, bodyMargin: "12px 0 0" },
} as const;

const buttonStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minWidth: 34,
  height: 34,
  border: "1px solid var(--tourkit-line)",
  borderRadius: 8,
  background: "var(--tourkit-bg)",
  color: "var(--tourkit-ink)",
  cursor: "pointer",
};

/** Focus is somewhere typing goes; arrow keys there move the caret, not the tour. */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"], [role="slider"], [role="spinbutton"]')) return true;
  return target instanceof HTMLElement && target.isContentEditable;
}

export function TutorialOverlay(props: TutorialOverlayProps) {
  const {
    highlightStyle, anchor, step, stepIndex, stepCount, tutorialTitle, mode, spotlightStyle, status,
    suspended, suspensionReason, error, gateAdvance, autoplayDurationMs, autoplayProgressActive,
    onPrevious, onNext, onTogglePause, onStop, onNarrationComplete, revisiting = false,
    alreadyDone = false, onRestoreView, readyToFinish = false, labels = DEFAULT_TUTORIAL_PLAYER_LABELS,
    appearance, keyboardNavigation = false, renderCard,
  } = props;
  const {
    cardLayout, cardRef, domPolicyRef, onStopRef, narrationCompletedRef, pausedByTutorialRef, audioRef,
    showBox, ringRef, glow, centered, attached, regionRef, showPointer, pointerRef, arrowId,
    hintOffered, guided, blockedNonce, statusId, scrollAnchorIntoView, descriptionId,
  } = useTutorialStage(props);

  // Focus belongs to entering/leaving a step. Snapshot updates can supply a
  // fresh host callback while the learner is typing; only Escape needs it.
  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const card = cardRef.current;
    card?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Let the open application dialog handle Escape without also stopping
      // the tutorial. Tutorial surfaces themselves are excluded by the resolver.
      if (event.defaultPrevented || topmostApplicationDialog(anchor.ownerDocument, { includeFloatingWindows: false, domPolicy: domPolicyRef.current })) return;
      event.preventDefault();
      onStopRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      // A learner may have selected a different application field during this step.
      // Refocusing the old field can silently redirect a subsequent paste.
      const active = document.activeElement;
      if (previouslyFocused?.isConnected && (!active || active === document.body || card?.contains(active))) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [anchor.ownerDocument, cardRef, domPolicyRef, onStopRef, step.id]);

  const paused = status === "paused";
  const playbackPaused = paused || suspended;
  const busy = status === "executing" || status === "locating";
  // Practice needs no coaching line: the highlight and the "Done when …"
  // description say what to do, and the next step appearing says it worked.
  // Watch keeps one line explaining the automatic pacing.
  const statusMessage = suspensionReason === "context"
    ? `This step belongs to ${step.context?.label ?? "another view"}. Return there to continue.`
    : suspensionReason === "dialog"
    ? labels.dialogPaused
    : suspensionReason === "anchor-out-of-view"
      ? labels.anchorOutOfView
      : mode === "autoplay"
        ? (busy ? labels.watchPreparing : labels.watchPacing)
        : null;

  useEffect(() => {
    narrationCompletedRef.current = false;
    pausedByTutorialRef.current = false;
  }, [narrationCompletedRef, pausedByTutorialRef, step.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playbackPaused && !audio.paused) {
      pausedByTutorialRef.current = true;
      audio.pause();
      return;
    }
    if (!playbackPaused && pausedByTutorialRef.current) {
      pausedByTutorialRef.current = false;
      void audio.play().catch(() => undefined);
    }
  }, [audioRef, pausedByTutorialRef, playbackPaused]);

  const completeNarration = useCallback(() => {
    if (narrationCompletedRef.current) return;
    narrationCompletedRef.current = true;
    onNarrationComplete();
  }, [narrationCompletedRef, onNarrationComplete]);

  const cardHeading = [
    mode === "practice" ? labels.practice : labels.autoplay,
    step.overlay.showProgress ? formatTutorialLabel(labels.progress, { current: stepIndex + 1, total: stepCount }) : "",
  ].filter(Boolean).join(" · ");
  // Practice offers Next only where nothing is left to grade: reading steps,
  // revisits and outcomes present at entry. The final step offers Finish.
  const practiceOffersNext = revisiting || alreadyDone || step.completion === "continue";
  const practiceOffersFinish = readyToFinish || (stepIndex === stepCount - 1 && practiceOffersNext);
  const showSkip = appearance?.showSkip === true;
  const practiceFooter = stepIndex > 0 || practiceOffersNext || readyToFinish || showSkip;
  const nextAvailable = !suspended && !busy
    && (mode === "autoplay" || practiceOffersNext || practiceOffersFinish);
  const previousAvailable = !suspended && !busy && stepIndex > 0
    && (mode === "autoplay" || practiceFooter);
  const keyboardRef = useLatestRef({
    next: nextAvailable ? onNext : null,
    previous: previousAvailable ? onPrevious : null,
  });
  useEffect(() => {
    if (!keyboardNavigation) return;
    const document = anchor.ownerDocument;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      // Arrow keys in a field move the caret; an open application dialog
      // owns the keyboard while it is up.
      if (isEditableTarget(event.target)
        || topmostApplicationDialog(document, { includeFloatingWindows: false, domPolicy: domPolicyRef.current })) return;
      const press = event.key === "ArrowRight" ? keyboardRef.current.next : keyboardRef.current.previous;
      if (!press) return;
      event.preventDefault();
      // One step per press: a held key must not read past the whole tour.
      if (!event.repeat) press();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [anchor.ownerDocument, domPolicyRef, keyboardNavigation, keyboardRef]);

  // Accessible names keep their fuller English wording ("Next tutorial
  // step") until a host localises the visible label, which then names it.
  const spoken = (key: keyof TutorialPlayerLabels, english: string) =>
    labels[key] === DEFAULT_TUTORIAL_PLAYER_LABELS[key] ? english : labels[key];

  const skipButton = showSkip ? (
    <button
      type="button"
      onClick={onStop}
      data-testid="tutorial-skip"
      style={{ ...buttonStyle, minWidth: 0, border: "none", background: "transparent", padding: "0 4px", fontSize: 12, color: "var(--tourkit-ink-3)", textDecoration: "underline", textUnderlineOffset: 2, whiteSpace: "nowrap" }}
    >
      {labels.skip}
    </button>
  ) : null;
  // Export presentation can choose a yellow box, red pointer, or both.
  // An unconfigured application player retains its authored blue pointer.
  const accent = "var(--tourkit-accent)";
  const accentInk = "var(--tourkit-accent-ink)";
  const accentBorder = "var(--tourkit-ring)";
  const pointerColor = highlightStyle ? "#dc2626" : "#38bdf8";

  if (typeof document === "undefined") return null;

  const spotlightRing = showBox && (
    <div
      ref={ringRef}
      aria-hidden
      data-testid="tutorial-spotlight"
      className="tourkit-ring"
      style={{
        position: "fixed",
        zIndex: 7950,
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        opacity: 0,
        border: `3px solid ${accentBorder}`,
        borderRadius: 10,
        background: mode === "autoplay" && glow ? "color-mix(in srgb, var(--tourkit-ring) 12%, transparent)" : "transparent",
        boxShadow: "0 0 0 4px color-mix(in srgb, var(--tourkit-ring) 30%, transparent), 0 0 24px color-mix(in srgb, var(--tourkit-ring) 70%, transparent)",
        animation: "tourkit-glow 1.4s ease-in-out infinite",
        pointerEvents: "none",
        transition: "opacity 180ms ease",
      }}
    />
  );

  const metrics = CARD_METRICS[cardLayout.size] ?? CARD_METRICS.default;
  const cardPlacementStyle: CSSProperties = centered
    ? {
        left: "50%",
        top: "50%",
        transform: "translate(-50%, -50%)",
        width: `min(${metrics.centeredWidth}px, calc(100vw - 48px))`,
      }
    : attached
      ? {
          // Positioned by Floating UI once the card has been measured;
          // invisible until then so it never flashes in the corner first.
          left: 0,
          top: 0,
          opacity: 0,
          width: `min(${metrics.width}px, calc(100vw - 32px))`,
          transition: "opacity 120ms ease",
        }
      : {
          right: 16,
          bottom: 16,
          width: `min(${metrics.width}px, calc(100vw - 32px))`,
        };
  const regionOutline = (
    <div
      ref={regionRef}
      aria-hidden
      data-testid="tutorial-region"
      style={{
        position: "fixed",
        zIndex: 7940,
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        opacity: 0,
        border: `2px dashed ${pointerColor}`,
        borderRadius: 12,
        pointerEvents: "none",
        transition: "opacity 180ms ease",
      }}
    />
  );
  const pointerArrow = showPointer ? (
    <svg
      ref={pointerRef}
      aria-hidden
      data-testid="tutorial-pointer"
      className="tourkit-pointer"
      style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", zIndex: 7960, pointerEvents: "none", opacity: 0, transition: "opacity 180ms ease" }}
    >
      <defs>
        <marker id={arrowId} markerWidth="14" markerHeight="12" refX="12" refY="6" orient="auto" markerUnits="userSpaceOnUse">
          <path d="M0,0 L12,6 L0,12 z" fill={pointerColor} />
        </marker>
      </defs>
      <line x1="0" y1="0" x2="0" y2="0" stroke={pointerColor} strokeWidth={highlightStyle ? 4 : 3} strokeLinecap="round" markerEnd={`url(#${arrowId})`} style={{ filter: "drop-shadow(0 1px 2px rgba(15, 23, 42, 0.45))" }} />
    </svg>
  ) : null;

  // Status, hints, narration and Watch timing: the parts of the card that
  // keep unusual moments recoverable, whoever draws the rest of it.
  const hasNotice = Boolean((!suspended && step.narration) || statusMessage
    || (suspensionReason === "context" && onRestoreView) || suspensionReason === "anchor-out-of-view"
    || (!suspended && gateAdvance && hintOffered && step.check?.description)
    || (!suspended && guided && blockedNonce > 0)
    || (!suspended && mode === "autoplay" && autoplayDurationMs && autoplayProgressActive));
  const notice = (
    <>
        {!suspended && step.narration ? (
          <audio
            key={`${step.id}:${step.narration.src}:${step.narration.startMs}`}
            ref={audioRef}
            aria-label="Tutorial narration"
            controls
            autoPlay
            preload="auto"
            src={step.narration.src}
            onLoadedMetadata={(event) => {
              const audio = event.currentTarget;
              audio.currentTime = step.narration!.startMs / 1_000;
              void audio.play().catch(() => undefined);
            }}
            onTimeUpdate={(event) => {
              const audio = event.currentTarget;
              if (audio.currentTime * 1_000 < step.narration!.endMs) return;
              audio.pause();
              completeNarration();
            }}
            onEnded={completeNarration}
            onError={completeNarration}
            style={{ display: "block", width: "100%", height: 34, marginTop: 12 }}
          />
        ) : null}
        {statusMessage ? (
          <p id={statusId} data-testid="tutorial-status" style={{ margin: "12px 0 0", color: "var(--tourkit-ink-3)", fontSize: 12, lineHeight: 1.45 }}>
            {statusMessage}
          </p>
        ) : null}
        {suspensionReason === "context" && onRestoreView ? (
          <button type="button" data-testid="tutorial-return-to-view" onClick={() => void onRestoreView()} style={{ ...buttonStyle, marginTop: 10 }}>Return to this step’s view</button>
        ) : null}
        {suspensionReason === "anchor-out-of-view" ? (
          <button
            type="button"
            data-testid="tutorial-scroll-to-anchor"
            onClick={() => scrollAnchorIntoView()}
            style={{ ...buttonStyle, marginTop: 10, padding: "0 12px", gap: 6, fontSize: 13, fontWeight: 600 }}
          >
            <ArrowDownToLine size={15} />
            {labels.bringIntoView}
          </button>
        ) : null}
        {!suspended && gateAdvance && hintOffered && step.check?.description ? (
          <p
            data-testid="tutorial-check-hint"
            style={{ margin: "14px 0 0", color: "var(--tourkit-ink)", fontSize: 12, fontWeight: 600, lineHeight: 1.45 }}
          >
            {formatTutorialLabel(labels.doneWhen, { criterion: step.check.description })}
          </p>
        ) : null}
        {!suspended && guided && blockedNonce > 0 ? (
          <p
            data-testid="tutorial-blocked-hint"
            role="status"
            style={{ margin: "14px 0 0", color: accent, fontSize: 12, fontWeight: 600, lineHeight: 1.45 }}
          >
            {labels.blockedHint}
          </p>
        ) : null}
        {!suspended && mode === "autoplay" && autoplayDurationMs && autoplayProgressActive ? (
          <div style={{ marginTop: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, color: "var(--tourkit-ink-3)", fontSize: 10, fontWeight: 650 }}>
              <span>{playbackPaused ? "Auto-advance paused" : "Time to read"}</span>
              <span>{Math.max(1, Math.ceil(autoplayDurationMs / 1_000))}s</span>
            </div>
            <div
              data-testid="tutorial-read-progress"
              aria-label="Time before the tutorial continues"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              style={{ height: 4, borderRadius: 999, background: "var(--tourkit-track)", overflow: "hidden" }}
            >
              <div
                style={{
                  height: "100%",
                  width: 0,
                  background: accent,
                  animationName: "tourkit-read-progress",
                  animationDuration: `${autoplayDurationMs}ms`,
                  animationTimingFunction: "linear",
                  animationFillMode: "forwards",
                  animationPlayState: playbackPaused ? "paused" : "running",
                }}
              />
            </div>
          </div>
        ) : null}
    </>
  );
  const customCard = renderCard?.({
    step,
    stepIndex,
    stepCount,
    mode,
    title: step.overlay.title,
    body: step.overlay.body,
    progress: step.overlay.showProgress ? formatTutorialLabel(labels.progress, { current: stepIndex + 1, total: stepCount }) : "",
    labels,
    canGoNext: nextAvailable,
    isFinish: mode === "practice" ? practiceOffersFinish : stepIndex === stepCount - 1,
    canGoPrevious: previousAvailable,
    busy,
    suspended,
    paused,
    notice: hasNotice ? notice : null,
    next: onNext,
    error: null,
    previous: onPrevious,
    togglePause: onTogglePause,
    stop: onStop,
  });
  const { width: _builtInWidth, ...customCardPlacementStyle } = cardPlacementStyle;

  return createPortal(
    <div
      className="tourkit-overlay"
      data-testid="tutorial-overlay"
      data-spotlight-style={spotlightStyle}
      data-card-placement={cardLayout.placement}
      data-card-size={cardLayout.size}
      data-status={status}
      data-suspended={suspended ? "true" : "false"}
      data-suspension-reason={suspensionReason ?? ""}
      data-action-id={step.action?.id}
    >
      <style>{TUTORIAL_SURFACE_CSS + OVERLAY_CSS}</style>
      {showBox && regionOutline}
      {spotlightRing}
      {pointerArrow}
      <section
        ref={cardRef}
        role="dialog"
        aria-modal={false}
        aria-label={`${tutorialTitle}: tutorial step ${stepIndex + 1}`}
        aria-describedby={renderCard ? (statusMessage ? statusId : undefined) : suspended ? statusId : statusMessage ? `${descriptionId} ${statusId}` : descriptionId}
        aria-live="polite"
        tabIndex={-1}
        {...TUTORIAL_SURFACE_PROPS}
        // Names the card for review feedback ("the wording on this step").
        data-tutorial-step={step.id}
        data-custom-card={renderCard ? "true" : undefined}
        style={renderCard ? {
          position: "fixed",
          ...customCardPlacementStyle,
          zIndex: 8000,
          maxWidth: "calc(100vw - 32px)",
          outline: "none",
        } : {
          position: "fixed",
          ...cardPlacementStyle,
          zIndex: 8000,
          maxHeight: "calc(100vh - 32px)",
          overflowY: "auto",
          overflowX: "hidden",
          padding: metrics.padding,
          border: "1px solid var(--tourkit-line-soft)",
          borderRadius: 14,
          background: "var(--tourkit-bg)",
          color: "var(--tourkit-ink)",
          boxShadow: "0 20px 55px rgba(15, 23, 42, 0.32)",
          fontFamily: "var(--tourkit-font, ui-sans-serif, system-ui, sans-serif)",
          outline: "none",
        }}
      >
        {renderCard ? customCard : <>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span data-testid="tutorial-card-heading" style={{ fontSize: 12, fontWeight: 700, color: accent, letterSpacing: ".03em", textTransform: "uppercase" }}>
            {cardHeading}
          </span>
          <button type="button" onClick={onStop} aria-label={labels.stop} title={labels.stop} style={buttonStyle}>
            {appearance?.closeIcon === "close" ? <X size={16} /> : <Square size={14} fill="currentColor" />}
          </button>
        </div>
        <h2 style={{ display: suspended ? "none" : undefined, margin: metrics.titleMargin, fontSize: metrics.title, lineHeight: 1.25, letterSpacing: "-.01em" }}>{step.overlay.title}</h2>
        <p id={descriptionId} style={{ display: suspended ? "none" : undefined, margin: metrics.bodyMargin, color: "var(--tourkit-ink-2)", fontSize: metrics.body, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{step.overlay.body}</p>
        {!suspended && <StepReference key={step.id} step={step} />}
        {notice}
        {suspended ? null : mode === "practice" ? (
          // Action steps advance when the outcome lands. Reading steps and
          // outcomes already present at entry wait for explicit Next. Back lets a learner
          // re-read an earlier step; a step reached that way is a revisit —
          // the workspace already holds its outcome, so it is not graded again
          // and Next carries on. The final step waits for Finish so the
          // learner can look at the result before the celebration.
          practiceFooter ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 12 }}>
              {skipButton}
              <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: showSkip ? "flex-end" : "space-between", gap: 8 }}>
              <button
                type="button"
                onClick={onPrevious}
                disabled={stepIndex === 0 || busy}
                aria-label={spoken("previous", "Previous tutorial step")}
                style={{ ...buttonStyle, padding: "0 10px", gap: 4, fontSize: 13, opacity: stepIndex === 0 || busy ? 0.45 : 1 }}
              >
                <ChevronLeft size={16} />
                {labels.previous}
              </button>
              {practiceOffersFinish ? (
                <button
                  type="button"
                  onClick={onNext}
                  aria-label={spoken("finish", "Finish tutorial")}
                  data-testid="tutorial-finish"
                  disabled={busy}
                  style={{ ...buttonStyle, minWidth: 96, padding: "0 14px", gap: 4, fontSize: 13, fontWeight: 600, borderColor: accent, background: accent, color: accentInk }}
                >
                  {labels.finish}
                </button>
              ) : practiceOffersNext ? (
                <button
                  type="button"
                  onClick={onNext}
                  aria-label={spoken("next", "Next tutorial step")}
                  disabled={busy}
                  style={{ ...buttonStyle, minWidth: 76, padding: "0 12px", gap: 4, fontSize: 13, fontWeight: 600, borderColor: accent, background: accent, color: accentInk }}
                >
                  {labels.next}
                  <ChevronRight size={16} />
                </button>
              ) : null}
              </div>
            </div>
          ) : null
        ) : (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 10 }}>
            {skipButton}
            <button type="button" onClick={onPrevious} disabled={stepIndex === 0 || busy || suspended} aria-label={spoken("previous", "Previous tutorial step")} style={{ ...buttonStyle, opacity: stepIndex === 0 || busy || suspended ? 0.45 : 1 }}>
              <ChevronLeft size={18} />
            </button>
            <button type="button" onClick={onTogglePause} disabled={busy || suspended || Boolean(error)} aria-label={paused ? spoken("resume", "Resume tutorial") : spoken("pause", "Pause tutorial")} style={{ ...buttonStyle, minWidth: 92, gap: 6, opacity: busy || suspended || error ? 0.45 : 1 }}>
              {paused ? <Play size={16} fill="currentColor" /> : <Pause size={16} fill="currentColor" />}
              {paused ? labels.resume : labels.pause}
            </button>
            <button type="button" onClick={onNext} disabled={busy || suspended} aria-label={stepIndex === stepCount - 1 ? spoken("finish", "Finish tutorial") : spoken("next", "Next tutorial step")} style={{ ...buttonStyle, minWidth: 76, gap: 4, borderColor: accent, background: accent, color: accentInk, opacity: busy || suspended ? 0.45 : 1 }}>
              {stepIndex === stepCount - 1 ? labels.finish : labels.next}
              {stepIndex < stepCount - 1 ? <ChevronRight size={18} /> : null}
            </button>
          </div>
        )}
        </>}
      </section>
    </div>,
    document.body,
  );
}
