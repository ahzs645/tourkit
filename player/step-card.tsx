import type { ComponentPropsWithRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { Check, ChevronLeft, ChevronRight, Pause, Play, Square, X } from "lucide-react";
import type { TutorialMode } from "../core/schema";
import { DEFAULT_TUTORIAL_PLAYER_LABELS, formatTutorialLabel, type TutorialPlayerLabels } from "./types";

/**
 * The step card both players show: the live player attaches it to a control of
 * the application, the capture players to a control on the recorded page. It
 * draws what it is given and holds no state. The offline player bundles this
 * file, so import only light modules here (no driver.js, schema or placement).
 *
 * Colours come from the `--tourkit-*` tokens, which the surrounding surface
 * supplies. Styles are inline so a host's element rules (`button { … }`)
 * cannot reach the card and no stylesheet has to be loaded.
 */
export const STEP_CARD_METRICS = {
  compact: { centeredWidth: 360, width: 300, padding: 14, title: 16, titleMargin: "6px 0 0", body: 14, bodyMargin: "6px 0 0" },
  default: { centeredWidth: 440, width: 360, padding: 18, title: 22, titleMargin: "10px 0 0", body: 15, bodyMargin: "9px 0 0" },
  large: { centeredWidth: 600, width: 480, padding: 24, title: 29, titleMargin: "14px 0 0", body: 18, bodyMargin: "12px 0 0" },
} as const;

export type StepCardSize = keyof typeof STEP_CARD_METRICS;

/** The box around every card a player shows, from a step to "Welcome back". */
export const STEP_CARD_FRAME_STYLE = {
  boxSizing: "border-box",
  border: "1px solid var(--tourkit-line-soft)",
  borderRadius: 14,
  background: "var(--tourkit-bg)",
  color: "var(--tourkit-ink)",
  boxShadow: "0 20px 55px rgba(15, 23, 42, 0.32)",
  fontFamily: "var(--tourkit-font, ui-sans-serif, system-ui, sans-serif)",
} as const satisfies CSSProperties;

export const STEP_BUTTON_STYLE = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 4,
  minWidth: 34,
  minHeight: 34,
  padding: "6px 12px",
  border: "1px solid var(--tourkit-line)",
  borderRadius: 8,
  background: "var(--tourkit-bg)",
  color: "var(--tourkit-ink)",
  fontFamily: "inherit",
  fontSize: 13,
  lineHeight: 1.2,
  cursor: "pointer",
} as const satisfies CSSProperties;

export const STEP_PRIMARY_BUTTON_STYLE = {
  ...STEP_BUTTON_STYLE,
  borderColor: "var(--tourkit-primary, var(--tourkit-accent))",
  background: "var(--tourkit-primary, var(--tourkit-accent))",
  color: "var(--tourkit-primary-ink, var(--tourkit-accent-ink))",
  fontWeight: 600,
} as const satisfies CSSProperties;

const iconButton: CSSProperties = { ...STEP_BUTTON_STYLE, flexShrink: 0, padding: 0 };
const held = (disabled?: boolean): CSSProperties => disabled ? { opacity: 0.45, cursor: "not-allowed" } : {};

const STEP_CARD_CSS = `
.tourkit-step-card button:focus-visible { outline: 2px solid var(--tourkit-accent); outline-offset: 2px; }
.tourkit-step-card[dir="rtl"] :is(.lucide-chevron-left, .lucide-chevron-right) { transform: scaleX(-1); }
@media (pointer: coarse) { .tourkit-step-actions button { min-height: 44px !important; } }
@keyframes tourkit-read-progress { from { width: 0%; } to { width: 100%; } }
`;

/** "Practice · 2 of 5". An empty mode label, or no total, leaves the other part. */
export function stepCardHeading(labels: TutorialPlayerLabels, mode: TutorialMode, progress: { current: number; total: number } | null): string {
  return [
    mode === "practice" ? labels.practice : labels.autoplay,
    progress ? formatTutorialLabel(labels.progress, progress) : "",
  ].filter(Boolean).join(" · ");
}

export interface StepCardControls {
  /** Ends the run as a text button; only hosts that ask for Skip have it. */
  onSkip?: () => void;
  previous: { onPress: () => void; disabled?: boolean };
  /** Watch playback: pause it, resume it, or start it from Practice. */
  playback?: { action: "pause" | "resume" | "watch"; onPress: () => void; disabled?: boolean };
  /** Omitted while a Practice step waits for its outcome. */
  next?: { onPress: () => void; disabled?: boolean; finish?: boolean; testId?: string };
  /** Points the control out on a step that gives no hint. Takes the place of Next. */
  onShow?: () => void;
}

export interface StepCardProps extends Omit<ComponentPropsWithRef<"section">, "title" | "children"> {
  labels: TutorialPlayerLabels;
  size?: StepCardSize;
  heading: string;
  title: string;
  titleRef?: Ref<HTMLHeadingElement>;
  body: string;
  bodyId?: string;
  /** Keep only the heading and notice, while the step's control is unavailable. */
  textHidden?: boolean;
  stop?: { onPress: () => void; icon?: "stop" | "close" };
  reference?: ReactNode;
  notice?: ReactNode;
  controls?: StepCardControls | null;
}

export function StepCard({
  labels, size = "default", heading, title, titleRef, body, bodyId, textHidden = false,
  stop, reference, notice, controls, ...frame
}: StepCardProps): ReactElement {
  const metrics = STEP_CARD_METRICS[size] ?? STEP_CARD_METRICS.default;
  const hidden = textHidden ? "none" : undefined;
  return (
    <StepCardFrame {...frame} padding={metrics.padding}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <span data-testid="tutorial-card-heading" style={{ fontSize: 12, fontWeight: 700, color: "var(--tourkit-accent)", letterSpacing: ".03em", textTransform: "uppercase" }}>
          {heading}
        </span>
        {stop ? (
          <button type="button" onClick={stop.onPress} aria-label={labels.stop} title={labels.stop} style={iconButton}>
            {stop.icon === "close" ? <X size={16} /> : <Square size={14} fill="currentColor" />}
          </button>
        ) : null}
      </div>
      <h2 ref={titleRef} tabIndex={titleRef ? -1 : undefined} style={{ ...titleStyle, display: hidden, margin: metrics.titleMargin, fontSize: metrics.title }}>{title}</h2>
      <p id={bodyId} style={{ display: body ? hidden : "none", margin: metrics.bodyMargin, color: "var(--tourkit-ink-2)", fontSize: metrics.body, lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{body}</p>
      {reference}
      {notice}
      {controls ? <StepControls labels={labels} {...controls} /> : null}
    </StepCardFrame>
  );
}

export interface StepCompleteCardProps extends Omit<ComponentPropsWithRef<"section">, "title" | "children"> {
  labels: TutorialPlayerLabels;
  titleRef?: Ref<HTMLHeadingElement>;
  /** First tries that were right, when the lesson has scored steps. */
  score?: { correct: number; total: number };
  onPracticeAgain: () => void;
  /** Below the button. */
  after?: ReactNode;
}

/** The same card once the last step is done. */
export function StepCompleteCard({ labels, titleRef, score, onPracticeAgain, after, ...frame }: StepCompleteCardProps): ReactElement {
  const metrics = STEP_CARD_METRICS.default;
  return (
    <StepCardFrame {...frame} padding={metrics.padding}>
      <span aria-hidden style={{ display: "grid", placeItems: "center", width: 36, height: 36, borderRadius: "50%", background: "var(--tourkit-success-soft)", color: "var(--tourkit-success)" }}>
        <Check size={20} />
      </span>
      <h2 ref={titleRef} tabIndex={titleRef ? -1 : undefined} style={{ ...titleStyle, margin: metrics.titleMargin, fontSize: metrics.title }}>{labels.completeTitle}</h2>
      {score ? <p data-testid="tutorial-score" style={{ margin: metrics.bodyMargin, color: "var(--tourkit-ink-2)", fontSize: metrics.body, lineHeight: 1.6 }}>{formatTutorialLabel(labels.score, score)}</p> : null}
      <div className="tourkit-step-actions" style={{ display: "flex", marginTop: 14 }}>
        <button type="button" onClick={onPracticeAgain} style={STEP_PRIMARY_BUTTON_STYLE}>{labels.practiceAgain}</button>
      </div>
      {after ? <div style={{ marginTop: 14 }}>{after}</div> : null}
    </StepCardFrame>
  );
}

const titleStyle: CSSProperties = { color: "inherit", fontWeight: 600, lineHeight: 1.25, letterSpacing: "-.01em", outline: "none", overflowWrap: "anywhere" };

function StepCardFrame({ padding, className, style, children, ...rest }: ComponentPropsWithRef<"section"> & { padding: number }): ReactElement {
  return (
    <section {...rest} className={["tourkit-step-card", className].filter(Boolean).join(" ")}
      style={{ ...STEP_CARD_FRAME_STYLE, padding, overflowX: "hidden", overflowY: "auto", ...style }}>
      <style>{STEP_CARD_CSS}</style>
      {children}
    </section>
  );
}

function StepControls({ labels, onSkip, previous, playback, next, onShow }: StepCardControls & { labels: TutorialPlayerLabels }): ReactElement {
  // Accessible names keep their fuller English wording ("Next tutorial
  // step") until a host localises the visible label, which then names it.
  const spoken = (key: keyof TutorialPlayerLabels, english: string) =>
    labels[key] === DEFAULT_TUTORIAL_PLAYER_LABELS[key] ? english : labels[key];
  const playbackLabel = playback && {
    pause: { text: labels.pause, name: spoken("pause", "Pause tutorial") },
    resume: { text: labels.resume, name: spoken("resume", "Resume tutorial") },
    // A host may blank the mode in the heading; the button still needs a name.
    watch: { text: labels.autoplay || DEFAULT_TUTORIAL_PLAYER_LABELS.autoplay, name: spoken("autoplay", "Watch demonstration") || "Watch demonstration" },
  }[playback.action];
  return (
    <div className="tourkit-step-actions" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 12 }}>
      {onSkip ? (
        <button
          type="button"
          onClick={onSkip}
          data-testid="tutorial-skip"
          style={{ ...STEP_BUTTON_STYLE, minWidth: 0, border: "none", background: "transparent", padding: "0 4px", fontSize: 12, color: "var(--tourkit-ink-3)", textDecoration: "underline", textUnderlineOffset: 2, whiteSpace: "nowrap" }}
        >
          {labels.skip}
        </button>
      ) : null}
      <div style={{ display: "flex", flex: 1, flexWrap: "wrap", alignItems: "center", justifyContent: onSkip ? "flex-end" : "space-between", gap: 8 }}>
        <button type="button" onClick={previous.onPress} disabled={previous.disabled} aria-label={spoken("previous", "Previous tutorial step")}
          style={{ ...STEP_BUTTON_STYLE, padding: playback ? 0 : "6px 10px", ...held(previous.disabled) }}>
          <ChevronLeft size={16} />
          {/* Three controls share the row, so Back is its arrow alone. */}
          {playback ? null : labels.previous}
        </button>
        {playback && playbackLabel ? (
          <button type="button" onClick={playback.onPress} disabled={playback.disabled} aria-label={playbackLabel.name}
            style={{ ...STEP_BUTTON_STYLE, minWidth: 92, gap: 6, ...held(playback.disabled) }}>
            {playback.action === "pause" ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
            {playbackLabel.text}
          </button>
        ) : null}
        {onShow ? <button type="button" onClick={onShow} style={{ ...STEP_BUTTON_STYLE, minWidth: 76 }}>{labels.showMe}</button> : null}
        {next ? (
          <button type="button" onClick={next.onPress} disabled={next.disabled} data-testid={next.testId}
            aria-label={next.finish ? spoken("finish", "Finish tutorial") : spoken("next", "Next tutorial step")}
            style={{ ...STEP_PRIMARY_BUTTON_STYLE, minWidth: 76, ...held(next.disabled) }}>
            {next.finish ? labels.finish : labels.next}
            {next.finish ? null : <ChevronRight size={16} />}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** One quiet line under the instructions: why the card waits, or how it moves on. */
export function StepCardStatus({ id, children }: { id?: string; children: ReactNode }): ReactElement {
  return (
    <p id={id} data-testid="tutorial-status" style={{ margin: "12px 0 0", color: "var(--tourkit-ink-3)", fontSize: 12, lineHeight: 1.45 }}>
      {children}
    </p>
  );
}

/** How long Watch leaves this step up. Remount it (a new `key`) to start over. */
export function StepReadingTime({ durationMs, paused = false, labels = DEFAULT_TUTORIAL_PLAYER_LABELS }: { durationMs: number; paused?: boolean; labels?: Pick<TutorialPlayerLabels, "readingTime" | "readingTimePaused"> }): ReactElement {
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, color: "var(--tourkit-ink-3)", fontSize: 10, fontWeight: 650 }}>
        <span>{paused ? labels.readingTimePaused : labels.readingTime}</span>
        <span>{Math.max(1, Math.ceil(durationMs / 1_000))}s</span>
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
            background: "var(--tourkit-accent)",
            animationName: "tourkit-read-progress",
            animationDuration: `${durationMs}ms`,
            animationTimingFunction: "linear",
            animationFillMode: "forwards",
            animationPlayState: paused ? "paused" : "running",
          }}
        />
      </div>
    </div>
  );
}
