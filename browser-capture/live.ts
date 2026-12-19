import { destination, entryStep, fieldValue } from "./practice";
import { resolveTarget } from "./targets";
import type { BrowserCapturePackage, BrowserCaptureStep, BrowserCaptureTarget } from "./types";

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
  ring.style.cssText = "position:fixed;z-index:2147483646;pointer-events:none;outline:3px solid #6356d8;outline-offset:3px;border-radius:5px";
  const panel = doc.createElement("aside");
  panel.setAttribute("aria-label", "TourKit guide");
  panel.style.cssText = "position:fixed;bottom:12px;right:12px;max-width:min(350px,90vw);background:white;color:#20203a;box-shadow:0 4px 26px #17213a33;font:15px/1.5 system-ui;padding:16px;z-index:2147483647;border-radius:12px";
  const text = doc.createElement("p");
  text.setAttribute("role", "status");
  panel.append(text);
  const button = (label: string, run: () => void) => {
    const control = doc.createElement("button");
    control.type = "button";
    control.textContent = label;
    control.addEventListener("click", run);
    panel.append(control);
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
  button("Reset", reset);
  doc.body.append(ring, panel);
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
    Object.assign(ring.style, { left: rect.left + "px", top: rect.top + "px", width: rect.width + "px", height: rect.height + "px" });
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
    },
  };
}
