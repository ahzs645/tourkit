import { WRONG_VALUE } from "./messages";
import type { BrowserCapturePackage, BrowserCaptureStep, CaptureCondition } from "./types";

export function entryStep(capture: BrowserCapturePackage) {
  return capture.steps.findIndex(step => !step.disabled && (!capture.manifest?.entryStepId || step.id === capture.manifest.entryStepId));
}

export function passes(condition: CaptureCondition, variables: ReadonlyMap<string, string>): boolean {
  const value = variables.get(condition.variable)?.trim() ?? "";
  switch (condition.operator) {
    case "required": return value.length > 0;
    case "equals": return value === condition.expected;
    case "contains": return value.includes(condition.expected ?? "");
    case "minLength": return value.length >= Number(condition.expected);
  }
}

/** The step after this one when none is named. Feedback is only ever shown for an answer. */
export function followingStep(steps: readonly BrowserCaptureStep[], index: number): number {
  return steps.findIndex((candidate, at) => at > index && !candidate.disabled && candidate.scene?.kind !== "feedback");
}

/** Watch follows the recorded chronology. Practice follows the authored graph. */
export function destination(steps: BrowserCaptureStep[], index: number, variables: ReadonlyMap<string, string>, practice: boolean) {
  const step = steps[index];
  const next = followingStep(steps, index);
  if (!practice || !step) return { index: next };
  const invalid = step.condition && !passes(step.condition, variables);
  if (!invalid && step.finishOnSuccess) return { index: -1 };
  const target = invalid ? step.condition?.otherwise : step.nextStepId;
  const message = invalid ? step.condition?.message || WRONG_VALUE : "";
  if (invalid && !target) return { index, message, blocked: true };
  if (!target) return { index: next };
  const to = steps.findIndex(candidate => candidate.id === target && !candidate.disabled);
  return to < 0 ? { index, message: "This path is unavailable. Choose a different action.", blocked: true } : { index: to, message };
}

/** Steps this one names explicitly: its branch, its retry step, links and simulated hotspots. */
export function namedRoutes(step: BrowserCaptureStep): string[] {
  return [step.nextStepId, step.condition?.otherwise, ...(step.links ?? []).map(link => link.stepId),
    ...(step.rules ?? []).flatMap(rule => rule.kind === "hotspot" ? [rule.destination] : [])].filter(id => id !== undefined);
}

/** Every step Practice can move to from here, whatever the learner answers. */
export function practiceRoutes(steps: readonly BrowserCaptureStep[], index: number): number[] {
  const step = steps[index]!;
  const routes = namedRoutes(step).map(id => steps.findIndex(candidate => candidate.id === id && !candidate.disabled));
  if (!step.nextStepId && !step.finishOnSuccess) routes.push(followingStep(steps, index));
  return routes.filter(at => at >= 0);
}

/** Practice values a step reads in its condition, bindings and rules. */
export function variablesUsed(step: BrowserCaptureStep): Set<string> {
  const used = new Set<string>();
  if (step.condition) used.add(step.condition.variable);
  for (const rule of step.rules ?? []) if (rule.kind === "calculate") {
    for (const operand of [rule.left, rule.right]) if (typeof operand === "string") used.add(operand);
  }
  for (const match of JSON.stringify([step.bindings?.map(binding => binding.template), step.rules]).matchAll(/\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/g)) used.add(match[1]!);
  return used;
}

/** Practice values a step stores from the learner's answer or a rule. */
export function variablesStored(step: BrowserCaptureStep): Set<string> {
  const stored = new Set<string>();
  if (step.variable) stored.add(step.variable);
  for (const rule of step.rules ?? []) if ("variable" in rule) {
    stored.add(rule.variable);
    if (rule.kind === "upload") stored.add(rule.variable + "_content");
  }
  return stored;
}

export function fieldValue(element: Element): string | undefined {
  if (!["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName)) return undefined;
  const field = element as HTMLInputElement;
  if (["password", "file", "hidden"].includes(field.type)) return undefined;
  if (["checkbox", "radio"].includes(field.type)) return String(field.checked);
  if (element.tagName === "SELECT") return (element as HTMLSelectElement).selectedOptions[0]?.text ?? "";
  return field.value;
}

export function renderTemplate(template: string, variables: ReadonlyMap<string, string>): string {
  return template.replace(/\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/g, (_, key: string) => variables.get(key) ?? "");
}
