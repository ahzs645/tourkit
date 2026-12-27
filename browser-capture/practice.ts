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

/** Watch follows the recorded chronology. Practice follows the authored graph. */
export function destination(steps: BrowserCaptureStep[], index: number, variables: ReadonlyMap<string, string>, practice: boolean) {
  const step = steps[index];
  const next = steps.findIndex((candidate, at) => at > index && !candidate.disabled);
  if (!practice || !step) return { index: next };
  const invalid = step.condition && !passes(step.condition, variables);
  if (!invalid && step.finishOnSuccess) return { index: -1 };
  const target = invalid ? step.condition?.otherwise : step.nextStepId;
  const message = invalid ? step.condition?.message || "Check your answer and try again." : "";
  if (invalid && !target) return { index, message, blocked: true };
  if (!target) return { index: next };
  const to = steps.findIndex(candidate => candidate.id === target && !candidate.disabled);
  return to < 0 ? { index, message: "This path is unavailable. Choose a different action.", blocked: true } : { index: to, message };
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
