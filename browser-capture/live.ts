import { destination, entryStep, fieldValue } from "./practice";
import { resolveTarget } from "./targets";
import type { BrowserCapturePackage, BrowserCaptureStep, BrowserCaptureTarget } from "./types";
import { HIGHLIGHT_RING_CLASS, HIGHLIGHT_RING_CSS, HIGHLIGHT_RING_PADDING, HIGHLIGHT_RING_STYLE } from "../shared/highlight-ring";
import { TOURKIT_TOKENS_CSS } from "../shared/tokens";

const SURFACE = "tourkit-live-guide";
/** The step card's look (player/step-card.tsx), for a guide that runs without React. */
const SURFACE_CSS = `${TOURKIT_TOKENS_CSS}${HIGHLIGHT_RING_CSS}
aside.${SURFACE} { position: fixed; bottom: 12px; right: 12px; z-index: 2147483647; box-sizing: border-box; width: min(360px, calc(100vw - 24px)); padding: 18px; border: 1px solid var(--tourkit-line-soft); border-radius: 14px; background: var(--tourkit-bg); color: var(--tourkit-ink); box-shadow: 0 20px 55px rgba(15, 23, 42, 0.32); font: 15px/1.6 var(--tourkit-font, ui-sans-serif, system-ui, sans-serif); }
aside.${SURFACE} p { margin: 0 0 12px; color: inherit; font: inherit; }
aside.${SURFACE} div { display: flex; flex-wrap: wrap; gap: 8px; }
aside.${SURFACE} button { min-height: 34px; padding: 6px 12px; border: 1px solid var(--tourkit-line); border-radius: 8px; background: var(--tourkit-bg); color: var(--tourkit-ink); font: 13px/1.2 var(--tourkit-font, ui-sans-serif, system-ui, sans-serif); cursor: pointer; }
aside.${SURFACE} button.is-primary { border-color: var(--tourkit-primary, var(--tourkit-accent)); background: var(--tourkit-primary, var(--tourkit-accent)); color: var(--tourkit-primary-ink, var(--tourkit-accent-ink)); font-weight: 600; }
aside.${SURFACE} button:disabled { opacity: 0.45; cursor: not-allowed; }
aside.${SURFACE} button:focus-visible { outline: 2px solid var(--tourkit-accent); outline-offset: 2px; }
`;

export interface LiveCaptureHost {
  document: Document;
  /** Map a recorded node to an application-specific control when necessary. */
  find?: (target: BrowserCaptureTarget) => Element | null;
  /** Reopen the requested application state on Back, Retry or Reset. */
  restore: (step: BrowserCaptureStep, reason: "reset" | "back" | "retry") => void;
  onChange?: (step: BrowserCaptureStep | undefined, message: string) => void;
}

/** Opt-in guidance inside an owned application. Only the application's own
 * event handlers perform actions. The guide never clicks or submits a form. */
export function guideCapturedLesson(capture: BrowserCapturePackage, host: LiveCaptureHost) {
  const doc = host.document;
  const win = doc.defaultView!;
  let index = entryStep(capture);
  const history: number[] = [];
  const variables = new Map<string, string>();
  const current = () => capture.steps[index];
  const resolve = (target?: BrowserCaptureTarget) => !target ? null : host.find?.(target) ??
    resolveTarget(target, doc, { getNode: () => null });
  const ring = doc.createElement("div");
  ring.setAttribute("aria-hidden", "true");
  ring.className = `${SURFACE} ${HIGHLIGHT_RING_CLASS}`;
  Object.assign(ring.style, HIGHLIGHT_RING_STYLE, { position: "fixed", zIndex: "2147483646" });
  const style = doc.createElement("style");
  style.textContent = SURFACE_CSS;
  const panel = doc.createElement("aside");
  panel.setAttribute("aria-label", "Tourkit guide");
  panel.className = SURFACE;
  const text = doc.createElement("p");
  text.setAttribute("role", "status");
  const actions = doc.createElement("div");
  panel.append(text, actions);
  const button = (label: string, run: () => void) => {
    const control = doc.createElement("button");
    control.type = "button";
    control.textContent = label;
    control.addEventListener("click", run);
    actions.append(control);
    return control;
  };
  const back = button("Back", () => {
    const prior = history.pop();
    if (prior !== undefined) restore(prior, "back");
  });
  const retry = button("Retry", () => {
    if (current()?.variable) variables.delete(current()!.variable!);
    if (current()) restore(index, "retry");
  });
  const next = button("Next", advance);
  next.className = "is-primary";
  button("Reset", reset);
  doc.body.append(style, ring, panel);
  function update(message = "") {
    const step = current();
    text.textContent = step ? [step.title, step.instruction, message].filter(Boolean).join(" · ") : "Walkthrough complete";
    next.disabled = !step;
    retry.disabled = !step;
    back.disabled = !history.length;
    host.onChange?.(step, message);
  }
  function restore(to: number, reason: "back" | "retry" | "reset") {
    index = to;
    if (current()) host.restore(current()!, reason);
    update();
  }
  function reset() {
    variables.clear();
    history.length = 0;
    restore(entryStep(capture), "reset");
  }
  function visit(to: number, message?: string) {
    if (index !== to) history.push(index);
    index = to;
    update(message);
  }
  function advance() {
    const step = current();
    if (!step) return;
    const target = resolve(step.target);
    const value = target ? fieldValue(target) : undefined;
    if (step.value !== undefined && value !== step.value) return update("Check your answer and try again.");
    if (step.variable && value !== undefined) variables.set(step.variable, value);
    const route = destination(capture.steps, index, variables, true);
    visit(route.index, route.message);
  }
  function observe(event: Event) {
    const step = current();
    const source = event.composedPath()[0] as Node;
    if (!step || !source?.nodeType || panel.contains(source)) return;
    if (event.type === "click") {
      const link = step.links?.find(item => resolve(item.target)?.contains(source));
      if (link) {
        const to = capture.steps.findIndex(item => item.id === link.stepId && !item.disabled);
        if (to >= 0) visit(to);
        return;
      }
    }
    if (!resolve(step.target)?.contains(source)) return;
    if ((step.action === event.type && event.type !== "input") ||
        (step.action === "input" && (event.type === "change" || (event.type === "keydown" && (event as KeyboardEvent).key === "Enter"))) ||
        (step.action === "key" && event.type === "keydown" && step.key === (event as KeyboardEvent).key)) advance();
  }
  const events = ["click", "keydown", "change", "scroll"];
  for (const name of events) doc.addEventListener(name, observe, true);
  function paint() {
    const rect = resolve(current()?.target)?.getBoundingClientRect();
    ring.hidden = !rect?.width || !rect.height;
    if (!rect) return;
    Object.assign(ring.style, {
      left: rect.left - HIGHLIGHT_RING_PADDING + "px", top: rect.top - HIGHLIGHT_RING_PADDING + "px",
      width: rect.width + HIGHLIGHT_RING_PADDING * 2 + "px", height: rect.height + HIGHLIGHT_RING_PADDING * 2 + "px",
    });
    panel.style.bottom = rect.bottom > win.innerHeight - panel.offsetHeight - 16 ? "auto" : "12px";
    panel.style.top = panel.style.bottom === "auto" ? "12px" : "auto";
  }
  const timer = win.setInterval(paint, 120);
  update();
  paint();
  return {
    next: advance, reset, current, getVariables: () => Object.fromEntries(variables),
    destroy() {
      win.clearInterval(timer);
      for (const name of events) doc.removeEventListener(name, observe, true);
      panel.remove();
      ring.remove();
      style.remove();
    },
  };
}
