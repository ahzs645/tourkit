import { addWrittenSteps, editSceneText, insertionPoint } from "../browser-capture/scene";
import type { BrowserCaptureElementEdit, BrowserCapturePackage, BrowserCaptureStep, BrowserCaptureTarget, BrowserCaptureTextEdit, BrowserCaptureEvent, JsonValue } from "../browser-capture/types";

function withoutScreenshotGuide({ screenshotGuide: _guide, ...step }: BrowserCaptureStep): BrowserCaptureStep { return step; }

/** Edits preserve the recorded timeline and privacy provenance. */
export function updateCaptureStep(capture: BrowserCapturePackage, id: string, patch: Partial<BrowserCaptureStep>): BrowserCapturePackage {
  const removedFrame = "screenshot" in patch && !patch.screenshot;
  const steps = capture.steps.map((step) => {
    if (step.id !== id) return removedFrame && step.screenshotGuide?.frameStepId === id ? withoutScreenshotGuide(step) : step;
    const edited = { ...step, ...patch, id: step.id };
    // Optional controls can be cleared. Never persist undefined in the wire format.
    for (const key of Object.keys(edited) as (keyof BrowserCaptureStep)[]) if (edited[key] === undefined) delete edited[key];
    if (!removedFrame) return edited;
    delete edited.screenshotAtMs;
    return edited.screenshotGuide?.frameStepId === id ? withoutScreenshotGuide(edited) : edited;
  });
  const next = { ...capture, updatedAt: new Date().toISOString(), steps };
  if (patch.disabled && capture.manifest?.entryStepId === id) {
    next.manifest = { ...capture.manifest };
    delete next.manifest.entryStepId;
  }
  return next;
}

export function replaceCaptureCheckpoint(capture: BrowserCapturePackage, id: string, sourceId: string): BrowserCapturePackage {
  const source = capture.steps.find((step) => step.id === sourceId);
  if (!source || id === sourceId) return capture;
  const steps = capture.steps.map((step) => {
    if (step.id !== id) return step;
    const { afterMs: _after, sourceDocumentId: _document, target: _target, value: _value, snapshotIndex: _snapshot, key: _key, focusNodeId: _focus, ...original } = step;
    const { atMs, afterMs, sourceDocumentId, target, action, value, snapshotIndex, key, focusNodeId, screenshot, screenshotAtMs } = source;
    // Practice controls name nodes of the recorded page, so they cannot follow
    // the step to a different page. Its wording, checks and routes can.
    if (step.sourceDocumentId !== sourceDocumentId) for (const field of ["links", "bindings", "rules"] as const) delete original[field];
    const replacement: BrowserCaptureStep = { ...original, atMs, action, ...(afterMs === undefined ? {} : { afterMs }),
      ...(sourceDocumentId ? { sourceDocumentId } : {}), ...(target ? { target } : {}), ...(value === undefined ? {} : { value }),
      ...(snapshotIndex === undefined ? {} : { snapshotIndex }), ...(key === undefined ? {} : { key }), ...(focusNodeId === undefined ? {} : { focusNodeId }) };
    if (screenshot) {
      replacement.screenshot = screenshot;
      delete replacement.screenshotAtMs;
      if (screenshotAtMs !== undefined) replacement.screenshotAtMs = screenshotAtMs;
      if (step.screenshotGuide) replacement.screenshotGuide = { ...step.screenshotGuide, frameStepId: step.id };
    }
    return replacement;
  });
  return { ...capture, steps, updatedAt: new Date().toISOString(),
    ...(capture.textEdits ? { textEdits: capture.textEdits.filter((edit) => edit.stepId !== id) } : {}) };
}

export function saveCaptureElementEdit(capture: BrowserCapturePackage, id: string, edit?: BrowserCaptureElementEdit): BrowserCapturePackage {
  const prior = capture.elementEdits?.find((entry) => entry.id === id);
  const elementEdits = (capture.elementEdits ?? []).filter((entry) => entry.id !== id);
  if (edit) elementEdits.push(edit);
  const textEdits = edit?.text === undefined || edit.text === prior?.text ? capture.textEdits : capture.textEdits?.filter((textEdit) =>
    textEdit.target.nodeId !== edit.target.nodeId || textEdit.target.documentId !== edit.target.documentId || (edit.stepId && textEdit.stepId !== edit.stepId));
  return { ...capture, elementEdits, ...(textEdits ? { textEdits } : {}), updatedAt: new Date().toISOString(), privacy: { ...capture.privacy, mode: "unreviewed" } };
}

export function applyCaptureTextBatch(capture: BrowserCapturePackage, edits: BrowserCaptureTextEdit[]): BrowserCapturePackage {
  const key = (edit: BrowserCaptureTextEdit) => JSON.stringify([edit.stepId, edit.target.documentId, edit.nodeId]);
  const next = new Map((capture.textEdits ?? []).map((edit) => [key(edit), edit]));
  const scenes = new Set(capture.steps.filter((step) => step.scene).map((step) => step.id));
  for (const edit of edits) {
    // A written screen shows its step's own text, so change it there.
    if (scenes.has(edit.stepId)) capture = editSceneText(capture, edit.stepId, edit.nodeId, edit.text);
    else next.set(key(edit), edit);
  }
  return { ...capture, textEdits: [...next.values()], updatedAt: new Date().toISOString(), privacy: { ...capture.privacy, mode: "unreviewed" } };
}

export function moveCaptureStep(capture: BrowserCapturePackage, id: string, direction: -1 | 1): BrowserCapturePackage {
  const from = capture.steps.findIndex((step) => step.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= capture.steps.length) return capture;
  const steps = [...capture.steps];
  [steps[from], steps[to]] = [steps[to]!, steps[from]!];
  return { ...capture, steps, updatedAt: new Date().toISOString() };
}

/** A copy that follows the original and goes on to wherever that went. */
export function duplicateCaptureStep(capture: BrowserCapturePackage, id: string): { capture: BrowserCapturePackage; id: string } {
  const original = capture.steps.find((step) => step.id === id);
  if (!original) return { capture, id };
  const copyId = `copy-${crypto.randomUUID()}`;
  const copy = { ...original, id: copyId, title: `${original.title.slice(0, 190)} (copy)` };
  const feedback = original.scene?.kind === "feedback";
  const at = feedback ? capture.steps.indexOf(original) + 1 : insertionPoint(capture.steps, id).at;
  const source = feedback ? capture : { ...capture, steps: capture.steps.map((step) => {
    if (step !== original) return step;
    const { nextStepId: _next, finishOnSuccess: _finish, ...rest } = step;
    return rest;
  }) };
  if (original.scene) return { capture: addWrittenSteps(source, at, [copy]), id: copyId };
  const follow = <Edit extends { stepId?: string }>(edits: Edit[] | undefined, own: (edit: Edit) => Edit) => edits?.flatMap((edit) => edit.stepId === id ? [edit, own(edit)] : [edit]);
  const elementEdits = follow(capture.elementEdits, (edit) => ({ ...edit, id: `edit-${crypto.randomUUID()}`, stepId: copyId }));
  const textEdits = follow(capture.textEdits, (edit) => ({ ...edit, stepId: copyId }));
  return { id: copyId, capture: { ...source, updatedAt: new Date().toISOString(), steps: [...source.steps.slice(0, at), copy, ...source.steps.slice(at)],
    ...(elementEdits ? { elementEdits } : {}), ...(textEdits ? { textEdits } : {}) } };
}

/** Steps that led to the removed one go on to where it went. */
export function removeCaptureStep(capture: BrowserCapturePackage, id: string): BrowserCapturePackage {
  if (capture.steps.length <= 1) return capture;
  const removed = capture.steps.find((step) => step.id === id);
  const steps = capture.steps.filter(step => step.id !== id).map(step => {
    const copy = { ...step };
    if (copy.nextStepId === id) {
      delete copy.nextStepId;
      if (removed?.nextStepId && removed.nextStepId !== copy.id) copy.nextStepId = removed.nextStepId;
      else if (removed?.finishOnSuccess) copy.finishOnSuccess = true;
    }
    if (copy.condition?.otherwise === id) {
      copy.condition = { ...copy.condition };
      delete copy.condition.otherwise;
    }
    if (copy.rules) copy.rules = copy.rules.filter(rule => rule.kind !== "hotspot" || rule.destination !== id);
    if (copy.links) copy.links = copy.links.filter(link => link.stepId !== id);
    const guide = copy.screenshotGuide;
    if (guide?.frameStepId === id) return withoutScreenshotGuide(copy);
    if (guide?.hotspots?.some(hotspot => hotspot.destination === id)) copy.screenshotGuide = { ...guide, hotspots: guide.hotspots.map(hotspot => {
      if (hotspot.destination !== id) return hotspot;
      const { destination: _destination, ...choice } = hotspot;
      return choice;
    }) };
    return copy;
  });
  const next = { ...capture, updatedAt: new Date().toISOString(), steps, warnings: capture.warnings.filter(warning => warning.stepId !== id),
    ...(capture.elementEdits ? { elementEdits: capture.elementEdits.filter(edit => edit.stepId !== id) } : {}),
    ...(capture.textEdits ? { textEdits: capture.textEdits.filter(edit => edit.stepId !== id) } : {}) };
  if (capture.manifest?.entryStepId === id) {
    next.manifest = { ...capture.manifest };
    delete next.manifest.entryStepId;
  }
  return next;
}

export function captureTargetLabel(target?: BrowserCaptureTarget): string {
  return target?.label || target?.selector || (target ? `Element ${target.nodeId}` : "No element selected");
}

export function captureFileName(title: string, suffix: string): string {
  return `${title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "captured-tutorial"}${suffix}`;
}

const record = (value: JsonValue): value is { [key: string]: JsonValue } => Boolean(value && typeof value === "object" && !Array.isArray(value));

/**
 * Replaces a leaf element's captured content within its recording document.
 * This is a data edit, not a promise of comprehensive redaction: screenshots
 * and unrelated copies of the text must be reviewed separately.
 */
export function replaceCaptureTargetText(capture: BrowserCapturePackage, stepId: string, value: string): BrowserCapturePackage {
  const step = capture.steps.find((candidate) => candidate.id === stepId);
  if (!step?.target) throw new Error("Select an element before changing its text.");
  const nodeId = step.target.nodeId;
  const at = capture.events[0]!.timestamp + step.atMs;
  const markers = capture.events.flatMap((event) => event.type === 5 && record(event.data) && event.data.tag === "tourkit-document" && record(event.data.payload) && typeof event.data.payload.documentId === "string" ? [{ timestamp: event.timestamp, documentId: event.data.payload.documentId }] : []);
  const marker = markers.filter((event) => event.timestamp <= at).at(-1);
  const expectedDocument = step.sourceDocumentId ?? step.target.documentId;
  if (marker && expectedDocument && marker.documentId !== expectedDocument) throw new Error("This target belongs to another captured document. Select the correct element before editing its text.");
  // rrweb emits metadata again at periodic checkpoints. Explicit document
  // markers let an edit cover those checkpoints without leaking into a new page.
  const metas = capture.events.filter((event) => event.type === 4);
  const start = marker?.timestamp ?? metas.filter((event) => event.timestamp <= at).at(-1)?.timestamp ?? -Infinity;
  const end = marker ? markers.find((event) => event.timestamp > marker.timestamp && event.documentId !== marker.documentId)?.timestamp ?? Infinity : metas.find((event) => event.timestamp > at)?.timestamp ?? Infinity;
  const textIds = new Set<number>();
  let changed = false;
  let input = false;
  const changeTextNode = (node: { [key: string]: JsonValue }, textContent: string): JsonValue => {
    if (typeof node.id === "number") textIds.add(node.id);
    changed = true;
    return { ...node, textContent };
  };
  const changeNode = (node: JsonValue, incremental = false): JsonValue => {
    if (!record(node)) return node;
    if (node.id === nodeId && node.type === 2) {
      if (node.tagName === "input") {
        input = true;
        changed = true;
        return { ...node, attributes: { ...(record(node.attributes) ? node.attributes : {}), value } };
      }
      const children = Array.isArray(node.childNodes) ? node.childNodes : [];
      if (children.some((child) => record(child) && child.type === 2)) throw new Error("Choose a text-only element or input. This element contains other controls or markup.");
      let written = false;
      const childNodes = children.map((child) => {
        if (!record(child) || child.type !== 3) return child;
        const textContent = written ? "" : value;
        written = true;
        return changeTextNode(child, textContent);
      });
      if (!written && !incremental) throw new Error("This element has no captured text node. Select a text label or input.");
      return { ...node, childNodes };
    }
    return Array.isArray(node.childNodes) ? { ...node, childNodes: node.childNodes.map((child) => changeNode(child, incremental)) } : node;
  };
  const events = capture.events.map<BrowserCaptureEvent>((event) => {
    if (event.timestamp < start || event.timestamp >= end || !record(event.data)) return event;
    if (event.type === 2) return { ...event, data: { ...event.data, node: changeNode(event.data.node) } };
    if (event.type === 3 && event.data.source === 0 && Array.isArray(event.data.adds)) {
      let written = false;
      const adds = event.data.adds.map((addition) => {
        if (!record(addition) || !record(addition.node)) return addition;
        if (addition.parentId === nodeId && addition.node.type === 3) {
          const textContent = written ? "" : value;
          written = true;
          return { ...addition, node: changeTextNode(addition.node, textContent) };
        }
        return { ...addition, node: changeNode(addition.node, true) };
      });
      return { ...event, data: { ...event.data, adds } };
    }
    return event;
  }).map((event) => {
    if (event.timestamp < start || event.timestamp >= end || event.type !== 3 || !record(event.data)) return event;
    if (event.data.source === 5 && event.data.id === nodeId) return { ...event, data: { ...event.data, text: value } };
    if (event.data.source !== 0) return event;
    const data: { [key: string]: JsonValue } = { ...event.data };
    if (Array.isArray(data.texts)) data.texts = data.texts.map((change) => record(change) && typeof change.id === "number" && textIds.has(change.id) ? { ...change, value } : change);
    if (Array.isArray(data.attributes) && input) data.attributes = data.attributes.map((change) => record(change) && change.id === nodeId && record(change.attributes) && "value" in change.attributes ? { ...change, attributes: { ...change.attributes, value } } : change);
    return { ...event, data };
  });
  if (!changed) throw new Error("This element has no captured text node. Select a text label or input.");
  return {
    ...capture, events, updatedAt: new Date().toISOString(), privacy: { ...capture.privacy, mode: "unreviewed" },
    warnings: [...capture.warnings.filter((warning) => !(warning.code === "edited-interface-screenshots" && warning.stepId === step.id)), { code: "edited-interface-screenshots", message: "Interface text was edited. Screenshots and other copies of the original text require separate review.", stepId: step.id }],
  };
}

export function downloadCaptureFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
