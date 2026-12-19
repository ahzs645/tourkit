import { entryStep } from "./practice";
import { controlSelector } from "./targets";
import type { BrowserCapturePackage, BrowserCaptureStep, BrowserCaptureTarget } from "./types";

export interface CaptureControl {
  target: BrowserCaptureTarget;
  status: "Recorded" | "Simulated" | "Linked" | "Unavailable";
}

export function captureControls(doc: Document, step: BrowserCaptureStep, describe: (element: Element) => BrowserCaptureTarget | undefined) {
  const controls: CaptureControl[] = [];
  function visit(root: Document | ShadowRoot) {
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) visit(el.shadowRoot);
      if (el.tagName === "IFRAME" && (el as HTMLIFrameElement).contentDocument) visit((el as HTMLIFrameElement).contentDocument!);
      if (!el.matches(controlSelector) || !el.getClientRects().length || el.ownerDocument.defaultView?.getComputedStyle(el).visibility === "hidden") continue;
      const target = describe(el);
      if (!target) continue;
      const matches = (ref?: BrowserCaptureTarget) => ref?.nodeId === target.nodeId && (!ref.documentId || ref.documentId === target.documentId);
      const status = step.rules?.some(rule => "node" in rule && rule.node === target.nodeId) ? "Simulated" : el.matches(":disabled") ? "Unavailable" : step.links?.some(link => matches(link.target)) ? "Linked"
        : matches(step.target) && (step.condition || step.variable) ? "Simulated"
        : matches(step.target) && step.nextStepId ? "Linked"
        : matches(step.target) && step.action !== "continue" ? "Recorded" : "Unavailable";
      controls.push({ target, status });
    }
  }
  visit(doc);
  return controls;
}

/** Report only evidence in the package. An unknown path is never inferred as supported. */
export function captureCoverage(capture: BrowserCapturePackage) {
  const active = new Set(capture.steps.filter(step => !step.disabled).map(step => step.id));
  const defined = new Set(capture.steps.filter(step => !step.disabled).map(step => step.variable).filter(Boolean));
  for (const step of capture.steps) if (!step.disabled) for (const rule of step.rules ?? []) if ("variable" in rule) {
    defined.add(rule.variable);
    if (rule.kind === "upload") defined.add(rule.variable+"_content");
  }
  const findings = capture.warnings.map(item => item.message);
  const byId = new Map(capture.steps.map((s, index) => [s.id, index]));
  const reachable = new Set<string>();
  const pending = [entryStep(capture)];
  while (pending.length) {
    const index = pending.pop()!;
    const step = capture.steps[index];
    if (!step || step.disabled || reachable.has(step.id)) continue;
    reachable.add(step.id);
    if (!step.nextStepId && !step.finishOnSuccess) pending.push(capture.steps.findIndex((item, at) => at > index && !item.disabled));
    for (const id of [step.nextStepId, step.condition?.otherwise, ...(step.links ?? []).map(link => link.stepId), ...(step.rules ?? []).flatMap(rule => rule.kind === "hotspot" ? [rule.destination] : [])]) {
      if (id) pending.push(byId.get(id) ?? -1);
    }
  }
  for (const step of capture.steps) {
    if (step.disabled) continue;
    if (!reachable.has(step.id)) findings.push(step.title + " is unreachable in practice.");
    if (!step.target && !["navigate", "continue", "scroll"].includes(step.action)) findings.push(step.title + " needs a target.");
    const routes = [step.nextStepId, step.condition?.otherwise, ...(step.links ?? []).map(link => link.stepId), ...(step.rules ?? []).flatMap(rule => rule.kind === "hotspot" ? [rule.destination] : [])];
    if (routes.some(id => id && !active.has(id))) findings.push(step.title + " points to an unavailable step.");
    const used = (step.bindings ?? []).flatMap(binding => [...binding.template.matchAll(/\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/g)].map(match => match[1]));
    if (step.condition) used.push(step.condition.variable);
    for (const rule of step.rules ?? []) {
      if (rule.kind === "calculate") for (const operand of [rule.left,rule.right]) if (typeof operand === "string") used.push(operand);
      for (const m of JSON.stringify(rule).matchAll(/\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/g)) used.push(m[1]);
    }
    for (const name of new Set(used)) if (!defined.has(name)) findings.push(step.title + " uses an undefined variable " + name + ".");
  }
  return {
    steps: active.size,
    screenshots: capture.steps.filter(step => !step.disabled && step.screenshot).length,
    resources: capture.assets?.length ?? 0,
    fixtures: capture.services?.fixtures?.length ?? 0,
    findings: [...new Set(findings)],
  };
}
