import type { BrowserCapturePackage, BrowserCaptureStep } from "../browser-capture/types";

/**
 * The capture with only `step` in it, valid and looking as that step does in
 * the whole lesson. Edits made on other steps never show on this one, and its
 * routes lead to steps that are no longer there.
 */
export function captureWithOnlyStep(capture: BrowserCapturePackage, step: BrowserCaptureStep): BrowserCapturePackage {
  const here = ({ stepId }: { stepId?: string }) => !stepId || stepId === step.id;
  const { nextStepId: _next, links: _links, screenshotGuide: _guide, ...rest } = step;
  const alone: BrowserCaptureStep = rest;
  if (step.condition) {
    const { otherwise: _otherwise, ...condition } = step.condition;
    alone.condition = condition;
  }
  if (step.rules) alone.rules = step.rules.filter((rule) => rule.kind !== "hotspot");
  const { entryStepId: _entry, ...manifest } = capture.manifest ?? {};
  return {
    ...capture, steps: [alone], warnings: capture.warnings.filter(here),
    ...(capture.manifest ? { manifest: manifest as BrowserCapturePackage["manifest"] } : {}),
    ...(capture.elementEdits ? { elementEdits: capture.elementEdits.filter(here) } : {}),
    ...(capture.textEdits ? { textEdits: capture.textEdits.filter(here) } : {}),
  };
}
