"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { defaultTutorialProgressStore } from "./progress";
import { TUTORIAL_SURFACE_CSS, TUTORIAL_SURFACE_PROPS } from "./surface";
import { TutorialOverlay } from "./tutorial-overlay";
import { autoplayStepDurationMs } from "./playback-timing";
import { formatTutorialLabel } from "./types";
import type { TutorialPlayerProps } from "./types";
import { useTutorialPlayback } from "./use-tutorial-playback";

const pausedButtonStyle = {
  display: "inline-flex",
  alignItems: "center",
  padding: "7px 12px",
  border: "1px solid var(--tourkit-line)",
  borderRadius: 8,
  background: "var(--tourkit-bg)",
  color: "var(--tourkit-ink)",
  fontSize: 13,
  cursor: "pointer",
} as const;

const CONFETTI_COLORS = ["#0284c7", "#f59e0b", "#10b981", "#f43f5e", "#8b5cf6"];
const CONFETTI_DURATION_MS = 2_400;

/**
 * A single celebratory burst behind the completion dialog. Deliberately
 * dependency-free and one-shot: it plays once on mount, honors
 * prefers-reduced-motion, and cleans its canvas up when done.
 */
function CompletionConfetti() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const pieces = Array.from({ length: 140 }, (_, index) => ({
      x: canvas.width / 2 + (Math.random() - 0.5) * canvas.width * 0.3,
      y: canvas.height * 0.4,
      vx: (Math.random() - 0.5) * 14,
      vy: -6 - Math.random() * 10,
      size: 5 + Math.random() * 5,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.3,
      color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
    }));
    let frame = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const elapsed = now - startedAt;
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (elapsed >= CONFETTI_DURATION_MS) return;
      context.globalAlpha = Math.min(1, (CONFETTI_DURATION_MS - elapsed) / 600);
      for (const piece of pieces) {
        piece.x += piece.vx;
        piece.y += piece.vy;
        piece.vy += 0.35;
        piece.vx *= 0.99;
        piece.rotation += piece.spin;
        context.save();
        context.translate(piece.x, piece.y);
        context.rotate(piece.rotation);
        context.fillStyle = piece.color;
        context.fillRect(-piece.size / 2, -piece.size / 2, piece.size, piece.size * 0.6);
        context.restore();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-testid="tutorial-confetti"
      style={{ position: "fixed", inset: 0, pointerEvents: "none" }}
    />
  );
}

/**
 * Storage identity is also run identity. A host switching app/user scopes must
 * never write the old run's step or aliases into the newly supplied store.
 * The render-time guard resets the child before it can commit effects with a
 * new store; unchanged store objects preserve the existing run.
 */
export function TutorialPlayer(props: TutorialPlayerProps) {
  const store = props.progressStore ?? defaultTutorialProgressStore;
  const [scope, setScope] = useState(() => ({ store, version: 0 }));
  if (scope.store !== store) {
    setScope({ store, version: scope.version + 1 });
    return null;
  }
  return <TutorialPlayerRun key={scope.version} {...props} progressStore={store} />;
}

function TutorialPlayerRun(props: TutorialPlayerProps) {
  const {
    highlightStyle, manifest, onExecuteAction, resolveReturnAction, hintDelayMs, transitionMs, onError,
    completionActions, appearance, keyboardNavigation, renderCard,
  } = props;
  const {
    domPolicy, resolveContextActions, status, error, currentStep, errorKind, stepIndex, stop,
    completionDismissed, dismissCompletion, flatSteps, pendingResume, continueSavedRun,
    restartSavedRun, anchor, setError, setStatus, mode, labels, isLastStep, next, previous, revisiting,
    resumeStatus, regressedIndex, regressedFlat, repairRegression, dismissRegression, contextMismatch, spotlightStyle, interaction,
    cardLayout, suspended, suspensionReason, alreadyDone, readyToFinish, narrationComplete,
    guardedNext, togglePause, setNarrationComplete,
  } = useTutorialPlayback(props);

  const onErrorRef = useRef(onError);
  // Stored after each render, not during it. Effects run in order, so the error effect below sees the latest handler.
  useEffect(() => { onErrorRef.current = onError; });
  const errorCardRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (status !== "error" || !error || !currentStep) return;
    onErrorRef.current?.({ kind: errorKind, message: error, step: currentStep, stepIndex });
    errorCardRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error, status]);
  useEffect(() => {
    if (status !== "error") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      stop();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [status, stop]);

  // Escape dismisses the celebration card, matching the Escape that stops a
  // running tutorial: either way the key means "let me get back to work".
  useEffect(() => {
    if (status !== "complete" || completionDismissed) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      dismissCompletion();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [completionDismissed, dismissCompletion, status]);

  if (status === "complete") {
    if (!completionActions?.length || completionDismissed) return null;
    return (
      <div
        data-testid="tutorial-complete-backdrop"
        onClick={(event) => {
          // Only the backdrop itself dismisses; clicks inside the card bubble
          // through here too.
          if (event.target === event.currentTarget) dismissCompletion();
        }}
        style={{ position: "fixed", inset: 0, zIndex: 8200, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(15, 23, 42, 0.45)" }}
      >
        <CompletionConfetti />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Finished ${manifest.title}`}
          data-testid="tutorial-complete"
          {...TUTORIAL_SURFACE_PROPS}
          style={{ position: "relative", width: "min(420px, calc(100vw - 32px))", padding: 20, border: "1px solid var(--tourkit-line-soft)", borderRadius: 14, background: "var(--tourkit-bg)", color: "var(--tourkit-ink)", boxShadow: "0 24px 60px rgba(15, 23, 42, .35)", textAlign: "center" }}
        >
          <style>{TUTORIAL_SURFACE_CSS}</style>
          <button
            type="button"
            onClick={dismissCompletion}
            aria-label="Dismiss"
            title="Dismiss — stay where you are"
            data-testid="tutorial-complete-dismiss"
            style={{ position: "absolute", top: 8, right: 8, display: "inline-flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, padding: 0, border: "1px solid transparent", borderRadius: 8, background: "transparent", color: "var(--tourkit-ink-3)", fontSize: 16, lineHeight: 1, cursor: "pointer" }}
          >
            <X size={15} aria-hidden />
          </button>
          <div aria-hidden style={{ fontSize: 34, lineHeight: 1 }}>🎉</div>
          <strong style={{ display: "block", marginTop: 10, fontSize: 16 }}>Nice work — you did it!</strong>
          <p style={{ margin: "8px 0 16px", fontSize: 13, lineHeight: 1.55, color: "var(--tourkit-ink-2)" }}>
            You finished all {flatSteps.length} steps of “{manifest.title}”. What would you like to do next?
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            {completionActions.map((action) => (
              <button
                key={action.label}
                type="button"
                autoFocus={action.primary}
                onClick={action.onSelect}
                data-testid={action.primary ? "tutorial-complete-primary" : undefined}
                style={action.primary
                  ? { ...pausedButtonStyle, borderColor: "#0284c7", background: "#0284c7", color: "white", fontWeight: 600 }
                  : pausedButtonStyle}
              >
                {action.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!currentStep || status === "stopped") return null;

  if (status === "resume-prompt" && pendingResume) {
    return (
      <div
        data-testid="tutorial-resume-backdrop"
        style={{ position: "fixed", inset: 0, zIndex: 8200, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(15, 23, 42, 0.45)" }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Resume ${manifest.title}?`}
          data-testid="tutorial-resume-prompt"
          {...TUTORIAL_SURFACE_PROPS}
          style={{ width: "min(420px, calc(100vw - 32px))", padding: 20, border: "1px solid var(--tourkit-line-soft)", borderRadius: 14, background: "var(--tourkit-bg)", color: "var(--tourkit-ink)", boxShadow: "0 24px 60px rgba(15, 23, 42, .35)" }}
        >
          <style>{TUTORIAL_SURFACE_CSS}</style>
          <strong style={{ fontSize: 16 }}>Welcome back</strong>
          <p style={{ margin: "8px 0 14px", fontSize: 13, lineHeight: 1.55, color: "var(--tourkit-ink-2)" }}>
            {pendingResume.resolution === "earlier-step"
              ? <>The step you reached in “{manifest.title}” has since been removed. Continue picks up at step {pendingResume.stepIndex + 1} of {flatSteps.length}, the nearest earlier step that remains; starting over discards the saved progress.</>
              : <>You were on step {pendingResume.stepIndex + 1} of {flatSteps.length} of “{manifest.title}”.{pendingResume.resolution === "step-moved" ? " The lesson has changed since; Continue picks up at the same step." : ""} Continue brings the workspace back to that step; starting over discards the saved progress.</>}
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" autoFocus onClick={continueSavedRun} data-testid="tutorial-resume-continue" style={{ ...pausedButtonStyle, borderColor: "#0284c7", background: "#0284c7", color: "white", fontWeight: 600 }}>
              Continue
            </button>
            <button type="button" onClick={restartSavedRun} data-testid="tutorial-resume-restart" style={pausedButtonStyle}>
              Start over
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!anchor) {
    if (status === "error") {
      const returnAction = errorKind === "anchor" && currentStep && onExecuteAction
        ? resolveReturnAction?.(currentStep) ?? null
        : null;
      const takeMeBack = returnAction
        ? () => {
            void (async () => {
              try {
                await onExecuteAction!(returnAction, {
                  manifest,
                  step: currentStep,
                  stepIndex,
                  signal: new AbortController().signal,
                });
                setError(null);
                setStatus("idle");
              } catch {
                // The surface could not be restored; the card stays up and
                // auto-resume keeps watching.
              }
            })();
          }
        : null;
      const hostCard = renderCard && currentStep ? renderCard({
        step: currentStep,
        stepIndex,
        stepCount: flatSteps.length,
        mode,
        title: currentStep.overlay.title,
        body: currentStep.overlay.body,
        progress: currentStep.overlay.showProgress ? formatTutorialLabel(labels.progress, { current: stepIndex + 1, total: flatSteps.length }) : "",
        labels,
        canGoNext: true,
        isFinish: isLastStep,
        canGoPrevious: false,
        busy: false,
        suspended: false,
        paused: false,
        notice: null,
        error: {
          kind: errorKind,
          message: error ?? "",
          help: errorKind === "anchor" ? labels.errorAnchorHelp : labels.errorStepHelp,
          recoverLabel: takeMeBack ? labels.takeMeBack : labels.retry,
          recover: takeMeBack ?? (() => setStatus("idle")),
        },
        next,
        previous,
        togglePause: () => {},
        stop,
      }) : null;
      if (hostCard) {
        return (
          <div ref={errorCardRef} role="alert" tabIndex={-1} data-testid="tutorial-error" data-custom-card="true" {...TUTORIAL_SURFACE_PROPS} style={{ position: "fixed", right: 16, bottom: 16, zIndex: 8200, maxWidth: "calc(100vw - 32px)", outline: "none" }}>
            <style>{TUTORIAL_SURFACE_CSS}</style>
            {hostCard}
          </div>
        );
      }
      return (
        <div ref={errorCardRef} role="alert" tabIndex={-1} data-testid="tutorial-error" {...TUTORIAL_SURFACE_PROPS} style={{ position: "fixed", right: 16, bottom: 16, zIndex: 8200, width: 340, padding: 16, border: "1px solid var(--tourkit-line-soft)", borderRadius: 12, background: "var(--tourkit-bg)", color: "var(--tourkit-ink)", boxShadow: "0 16px 40px rgba(15, 23, 42, .25)" }}>
          <style>{TUTORIAL_SURFACE_CSS}</style>
          <strong>{labels.errorTitle}</strong>
          <p style={{ margin: "8px 0 4px", fontSize: 13, color: "var(--tourkit-ink-2)" }}>{error}</p>
          <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--tourkit-ink-3)" }}>
            {errorKind === "anchor" ? labels.errorAnchorHelp : labels.errorStepHelp}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {takeMeBack ? (
              <button type="button" onClick={takeMeBack} data-testid="tutorial-return" style={{ ...pausedButtonStyle, borderColor: "#0284c7", background: "#0284c7", color: "white", fontWeight: 600 }}>
                {labels.takeMeBack}
              </button>
            ) : (
              <button type="button" onClick={() => setStatus("idle")} style={{ ...pausedButtonStyle, borderColor: "#0284c7", background: "#0284c7", color: "white", fontWeight: 600 }}>
                {labels.retry}
              </button>
            )}
            <button type="button" onClick={next} style={pausedButtonStyle}>{labels.skipStep}</button>
            <button type="button" onClick={stop} style={pausedButtonStyle}>{labels.stopTutorial}</button>
          </div>
        </div>
      );
    }
    return <span data-testid="tutorial-locating" role="status" className="sr-only">Preparing tutorial step {stepIndex + 1}</span>;
  }

  // Practice mode is only practice if the step cannot be clicked past, so the
  // advance control is withheld until the learner completes the action. A
  // revisited step is the exception: its outcome is already in the workspace.
  const gateAdvance = mode === "practice"
    && currentStep.completion !== "continue"
    && !revisiting
    && (status === "waiting" || (status === "paused" && resumeStatus === "waiting"));
  const regressionCard = regressedFlat && (status === "waiting" || status === "showing") ? (
    <div
      role="status"
      data-testid="tutorial-regression"
      {...TUTORIAL_SURFACE_PROPS}
      style={{ position: "fixed", right: 16, bottom: 16, zIndex: 8300, width: 340, padding: 16, border: "1px solid var(--tourkit-line-soft)", borderRadius: 12, background: "var(--tourkit-bg)", color: "var(--tourkit-ink)", boxShadow: "0 16px 40px rgba(15, 23, 42, .25)" }}
    >
      <style>{TUTORIAL_SURFACE_CSS}</style>
      <strong>An earlier step came undone</strong>
      <p style={{ margin: "8px 0 4px", fontSize: 13, color: "var(--tourkit-ink-2)" }}>
        Step {regressedIndex! + 1}, “{regressedFlat.step.overlay.title}”, needs: {regressedFlat.step.check?.description}
      </p>
      <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--tourkit-ink-3)" }}>
        Take me back reopens that step; once it is fixed you return right here.
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button
          type="button"
          data-testid="tutorial-regression-return"
          onClick={repairRegression}
          style={{ ...pausedButtonStyle, borderColor: "#0284c7", background: "#0284c7", color: "white", fontWeight: 600 }}
        >
          Take me back
        </button>
        <button
          type="button"
          data-testid="tutorial-regression-dismiss"
          onClick={dismissRegression}
          style={pausedButtonStyle}
        >
          Keep going
        </button>
      </div>
    </div>
  ) : null;
  return (
    <>
    {regressionCard}
    <TutorialOverlay
      domPolicy={domPolicy}
      highlightStyle={highlightStyle}
      anchor={contextMismatch ? document.body : anchor}
      step={currentStep}
      stepIndex={stepIndex}
      stepCount={flatSteps.length}
      tutorialTitle={manifest.title}
      mode={mode}
      spotlightStyle={spotlightStyle}
      interaction={interaction}
      cardLayout={cardLayout}
      targetId={contextMismatch ? null : currentStep.target?.id ?? null}
      status={status}
      suspended={suspended}
      suspensionReason={suspensionReason}
      onRestoreView={currentStep.context && onExecuteAction && resolveContextActions(currentStep.context).length ? async () => {
        const signal = new AbortController().signal;
        try {
          setError(null);
          for (const action of resolveContextActions(currentStep.context!)) await onExecuteAction(action, { manifest, step: currentStep, stepIndex, signal });
        } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to restore this view."); }
      } : undefined}
      error={error}
      gateAdvance={gateAdvance}
      revisiting={revisiting}
      alreadyDone={alreadyDone && status === "showing"}
      readyToFinish={readyToFinish}
      autoplayDurationMs={mode === "autoplay" ? autoplayStepDurationMs(currentStep) : null}
      autoplayProgressActive={mode === "autoplay" && narrationComplete}
      onPrevious={previous}
      onNext={guardedNext}
      onTogglePause={togglePause}
      onStop={stop}
      onNarrationComplete={() => setNarrationComplete(true)}
      hintDelayMs={hintDelayMs}
      transitionMs={transitionMs}
      labels={labels}
      appearance={appearance}
      keyboardNavigation={keyboardNavigation}
      renderCard={renderCard}
    />
    </>
  );
}
