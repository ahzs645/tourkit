import { practiceRoutes, variablesStored, variablesUsed } from "./practice";
import type { BrowserCapturePackage, BrowserCaptureStep } from "./types";

const collections = (step: BrowserCaptureStep, kinds: readonly string[]) =>
  (step.rules ?? []).flatMap((rule) => "collection" in rule && kinds.includes(rule.kind) ? [rule.collection] : []);

/**
 * Whether a new session can open at this step and behave as if it had never
 * been interrupted. The recording rebuilds any screen by itself, but answers
 * and simulated records exist only in memory: once an earlier step may have
 * stored one that another step uses, a later step cannot be opened cold.
 */
export function canResumeCaptureAt(capture: BrowserCapturePackage, stepId: string): boolean {
  const { steps } = capture;
  const at = steps.findIndex((step) => step.id === stepId && !step.disabled);
  if (at < 0) return false;

  const previous = steps.map((): number[] => []);
  const readers = new Map<string, Set<number>>();
  const listed = new Set<string>();
  steps.forEach((step, index) => {
    if (step.disabled) return;
    for (const to of practiceRoutes(steps, index)) previous[to]!.push(index);
    // A question that checks its own answer asks for it again. Showing or calculating with it still needs the earlier one.
    const asksAgain = step.condition?.variable === step.variable;
    for (const name of variablesUsed(asksAgain ? { ...step, condition: undefined } : step)) readers.set(name, (readers.get(name) ?? new Set()).add(index));
    for (const name of collections(step, ["rows"])) listed.add(name);
  });

  const earlier = new Set<number>();
  const pending = [...previous[at]!];
  while (pending.length) {
    const index = pending.pop()!;
    if (earlier.has(index)) continue;
    earlier.add(index);
    pending.push(...previous[index]!);
  }
  for (const index of earlier) {
    const step = steps[index]!;
    if (collections(step, ["put", "remove"]).some((name) => listed.has(name))) return false;
    // Revisiting this very step in a loop stores its answer afresh.
    if (index !== at && [...variablesStored(step)].some((name) => [...readers.get(name) ?? []].some((reader) => reader !== index))) return false;
  }
  return true;
}
