import { createTutorialServiceSimulator } from "../simulation";
import { ruleSchema } from "./reconstruction/rules";
import { z } from "zod";
import { readingScreenshot, TutorialScreenshotSchema } from "../core/screenshot";
import { screenshotGuideSchema } from "./screenshot-walkthrough";
import { captureLanguages } from "./translation";
import { LANGUAGE_TAG } from "../core/translation";
import {
  DEFAULT_BROWSER_CAPTURE_LIMITS,
  type BrowserCaptureLimits,
  type BrowserCapturePackage,
  type JsonValue,
} from "./types";

const id = z.string().min(1).max(160).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/);
const time = z.number().finite().min(0);
const variable = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/).refine(value => !["constructor", "prototype"].includes(value));
const target = z.strictObject({
  nodeId: z.number().int().min(0), documentId: id.optional(),
  role: z.string().max(100).optional(),
  path: z.array(z.strictObject({ kind: z.enum(["shadow", "frame"]), nodeId: z.number().int().nonnegative() })).max(32).optional(),
  rect: z.strictObject({ x: z.number(), y: z.number(), width: time, height: time }).optional(),
  selector: z.string().max(2_000).optional(), label: z.string().max(500).optional(),
});
const appearanceColor = z.string().regex(/^#[0-9a-f]{6}$/i).optional();

/** Limits are checked before Zod walks the engine payload or allocates clones. */
export function assertBoundedCaptureJson(value: unknown, limits: BrowserCaptureLimits): asserts value is JsonValue {
  const stack: { value: unknown; depth: number }[] = [{ value, depth: 0 }];
  let nodes = 0;
  let bytes = 0;
  const encoder = new TextEncoder();
  while (stack.length) {
    const entry = stack.pop()!;
    if (++nodes > limits.maxNodes) throw new Error("Capture contains too many JSON values.");
    if (entry.depth > limits.maxDepth) throw new Error("Capture JSON nesting is too deep.");
    const current = entry.value;
    if (typeof current === "string") bytes += encoder.encode(current).length + 2;
    else if (current === null || typeof current === "boolean") bytes += 5;
    else if (typeof current === "number" && Number.isFinite(current)) bytes += 24;
    else if (current && typeof current === "object") {
      if (!Array.isArray(current) && Object.getPrototypeOf(current) !== Object.prototype && Object.getPrototypeOf(current) !== null) {
        throw new Error("Capture must contain plain JSON objects.");
      }
      for (const [key, child] of Object.entries(current)) {
        if (key === "__proto__" || key === "constructor" || key === "prototype") throw new Error("Capture contains an unsafe JSON property.");
        bytes += encoder.encode(key).length + 4;
        stack.push({ value: child, depth: entry.depth + 1 });
        if (stack.length + nodes > limits.maxNodes) throw new Error("Capture contains too many JSON values.");
      }
    } else throw new Error("Capture must contain JSON values only.");
    if (bytes > limits.maxBytes) throw new Error("Capture exceeds the size limit.");
  }
}

function limitsFor(overrides: Partial<BrowserCaptureLimits> = {}): BrowserCaptureLimits {
  const limits = { ...DEFAULT_BROWSER_CAPTURE_LIMITS, ...overrides };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`Invalid capture limit: ${key}.`);
  }
  return limits;
}

const embeddedAsset = /^data:(image\/(?:png|jpeg|webp|gif)|font\/(?:woff|woff2|ttf|otf)|application\/(?:font-woff|font-sfnt)|text\/css);base64,[A-Za-z0-9+/]+={0,2}$/i;

const languageTag = z.string().max(40).regex(LANGUAGE_TAG, "Use a language tag such as fr or pt-BR.");

const embeddedVideo = /^data:video\/(?:mp4|webm);base64,[A-Za-z0-9+/]+={0,2}$/;

function packageSchema(limits: BrowserCaptureLimits) {
  return z.strictObject({
    format: z.literal("tourkit-browser-capture"), version: z.literal(1), id,
    title: z.string().min(1).max(300),
    language: languageTag.optional(),
    translations: z.array(z.strictObject({ language: languageTag, strings: z.record(z.string().min(1).max(20_000), z.string().max(20_000)) })).max(100).optional(),
    createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
    engine: z.strictObject({ name: z.literal("rrweb"), version: z.string().min(1).max(100) }),
    viewport: z.strictObject({
      width: z.number().int().min(1).max(16_384), height: z.number().int().min(1).max(16_384),
      devicePixelRatio: z.number().finite().min(0.1).max(10).optional(),
    }),
    manifest: z.strictObject({
      mode: z.enum(["interface", "interface-with-fixtures"]), entryStepId: id.optional(), requires: z.array(id).max(32),
    }).optional(),
    services: z.strictObject({
      fixtures: z.array(z.strictObject({
        id, times: z.number().int().positive().optional(),
        request: z.strictObject({ method: z.string().max(16), url: z.string().max(4096), body: z.unknown().optional(), graphql: z.strictObject({ operationName: z.string().max(200), variables: z.record(z.string(), z.unknown()) }).optional() }),
        response: z.strictObject({ status: z.number().int().optional(), body: z.unknown().optional() }),
      })).max(500).optional(),
      collections: z.array(z.strictObject({
        name: id, path: z.string().max(2048), records: z.array(z.record(z.string(), z.unknown())).max(10000),
        required: z.array(id).optional(), searchFields: z.array(id).optional(), idField: id.optional(),
      })).max(100).optional(),
    }).optional(),
    privacy: z.strictObject({ mode: z.enum(["masked", "reviewed", "unreviewed"]), notes: z.string().max(10_000).optional() }),
    pages: z.array(z.strictObject({ id, origin: z.string().max(2_048), path: z.string().max(4_096) })).max(2_000).optional(),
    events: z.array(z.strictObject({ type: z.number().int().min(0).max(6), timestamp: time, data: z.custom<JsonValue>() })).min(1).max(limits.maxEvents),
    steps: z.array(z.strictObject({
      id, title: z.string().min(1).max(300), instruction: z.string().max(20_000), atMs: time, snapshotIndex: z.number().int().nonnegative().optional(),
      afterMs: time.optional(), action: z.enum(["click", "input", "change", "scroll", "navigate", "continue", "key"]),
      key: z.enum(["Enter", "Escape", "ArrowUp", "ArrowDown", "ArrowRight", "ArrowLeft", "Tab", " "]).optional(),
      focusNodeId: z.number().int().nonnegative().optional(),
      variable: variable.optional(), nextStepId: id.optional(), finishOnSuccess: z.boolean().optional(),
      condition: z.strictObject({
        variable, operator: z.enum(["required", "equals", "contains", "minLength"]),
        expected: z.string().max(2000).optional(), message: z.string().max(500).optional(), otherwise: id.optional(),
      }).optional(),
      rules: z.array(ruleSchema).max(50).optional(),
      bindings: z.array(z.strictObject({ target, template: z.string().max(4000) })).max(100).optional(),
      links: z.array(z.strictObject({ target, stepId: id })).max(100).optional(),
      target: target.optional(), sourceDocumentId: id.optional(),
      screenshot: TutorialScreenshotSchema.transform(readingScreenshot).optional(), screenshotAtMs: time.optional(), screenshotGuide: screenshotGuideSchema.optional(),
      value: z.string().max(20_000).optional(), disabled: z.boolean().optional(),
      scored: z.boolean().optional(),
      clip: z.strictObject({ mediaId: id, startMs: time, endMs: time }).optional(),
      scene: z.strictObject({
        kind: z.enum(["reading", "question", "feedback"]), accent: appearanceColor,
        answers: z.array(z.strictObject({ nodeId: z.number().int().nonnegative(), label: z.string().max(500) })).max(20).optional(),
      }).optional(),
    })).max(limits.maxSteps),
    resultsFile: z.boolean().optional(),
    assets: z.array(z.strictObject({ id, url: z.string().min(1).max(8_192), mime: z.string().max(100), dataUrl: z.string().max(16_000_000).regex(embeddedAsset) })).max(limits.maxAssets).optional(),
    media: z.array(z.strictObject({
      id, name: z.string().max(300), mime: z.enum(["video/mp4", "video/webm"]), dataUrl: z.string().max(60_000_000).regex(embeddedVideo),
      durationMs: time.positive(), width: z.number().int().min(1).max(16_384), height: z.number().int().min(1).max(16_384),
      captions: z.array(z.strictObject({ startMs: time, endMs: time, text: z.string().min(1).max(2_000) })).max(10_000).optional(),
    })).max(50).optional(),
    elementEdits: z.array(z.strictObject({ id, target, stepId: id.optional(), text: z.string().max(4000).optional(),
      image: TutorialScreenshotSchema.transform(readingScreenshot).optional(), color: appearanceColor, backgroundColor: appearanceColor,
      borderColor: appearanceColor, borderRadius: z.number().min(0).max(120).optional(), fontSize: z.number().min(6).max(120).optional(),
    })).max(limits.maxSteps).optional(),
    textEdits: z.array(z.strictObject({ stepId: id, target, nodeId: z.number().int().min(0), text: z.string().max(20_000) })).max(10_000).optional(),
    warnings: z.array(z.strictObject({ code: id, message: z.string().min(1).max(4_000), stepId: id.optional() })).max(10_000),
  });
}

export function captureDuration(capture: Pick<BrowserCapturePackage, "events">): number {
  return capture.events.length ? Math.max(0, capture.events[capture.events.length - 1]!.timestamp - capture.events[0]!.timestamp) : 0;
}

function uniqueIds(items: { id: string }[], label: string): Set<string> {
  const ids = new Set<string>();
  for (const item of items) {
    if (ids.has(item.id)) throw new Error(`Duplicate ${label} id: ${item.id}.`);
    ids.add(item.id);
  }
  return ids;
}

export function sanitizeCaptureSourceUrl(raw: string): { origin: string; path: string } {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only HTTP(S) source pages can be recorded.");
  return { origin: url.origin, path: url.pathname || "/" };
}

export function parseBrowserCapture(input: unknown, overrides: Partial<BrowserCaptureLimits> = {}): BrowserCapturePackage {
  const limits = limitsFor(overrides);
  let value: unknown = input;
  if (typeof input === "string") {
    if (new TextEncoder().encode(input).length > limits.maxBytes) throw new Error("Capture exceeds the size limit.");
    try { value = JSON.parse(input); } catch { throw new Error("Capture is not valid JSON."); }
  }
  assertBoundedCaptureJson(value, limits);
  const capture = packageSchema(limits).parse(value) as BrowserCapturePackage;
  const stepIds = uniqueIds(capture.steps, "step");
  if (capture.services) createTutorialServiceSimulator({ origin: "https://practice.invalid", ...capture.services });
  if (capture.manifest?.entryStepId && !capture.steps.some(step => step.id === capture.manifest!.entryStepId && !step.disabled)) throw new Error("The capture entry step must be available.");
  const pageIds = uniqueIds(capture.pages ?? [], "page");
  uniqueIds(capture.elementEdits ?? [], "element edit");
  for (const edit of capture.elementEdits ?? []) {
    if (edit.stepId && !stepIds.has(edit.stepId)) throw new Error(`Unknown step in element edit: ${edit.id}.`);
    if (edit.target.documentId && !pageIds.has(edit.target.documentId)) throw new Error(`Unknown page in element edit: ${edit.id}.`);
    if (!edit.stepId && !edit.target.documentId && pageIds.size > 1) throw new Error(`Choose a captured page for element edit: ${edit.id}.`);
  }
  const textKeys = new Set<string>();
  for (const edit of capture.textEdits ?? []) {
    const key = JSON.stringify([edit.stepId, edit.target.documentId, edit.nodeId]);
    if (!stepIds.has(edit.stepId) || edit.target.documentId && !pageIds.has(edit.target.documentId) || textKeys.has(key)) {
      throw new Error("A captured text edit has an invalid or duplicate target.");
    }
    textKeys.add(key);
  }
  uniqueIds(captureLanguages(capture).map((language) => ({ id: language.toLowerCase() })), "language");
  uniqueIds(capture.assets ?? [], "asset");
  const assetUrls = new Set<string>();
  for (const asset of capture.assets ?? []) {
    if (assetUrls.has(asset.url)) throw new Error(`Duplicate asset URL: ${asset.url}.`);
    assetUrls.add(asset.url);
    if (asset.dataUrl.slice(5, asset.dataUrl.indexOf(";")) !== asset.mime) throw new Error(`Asset MIME type does not match its data URL: ${asset.id}.`);
  }
  uniqueIds(capture.media ?? [], "video");
  for (const item of capture.media ?? []) if (!item.dataUrl.startsWith(`data:${item.mime};`)) throw new Error(`Video type does not match its data URL: ${item.id}.`);
  for (const { id: stepId, clip } of capture.steps) {
    if (!clip) continue;
    const video = capture.media?.find((item) => item.id === clip.mediaId);
    if (!video) throw new Error(`A step plays a video that is not in the package: ${stepId}.`);
    if (clip.endMs <= clip.startMs || clip.startMs >= video.durationMs) throw new Error(`A clip must end after it starts, within its video: ${stepId}.`);
  }
  for (const page of capture.pages ?? []) {
    const sanitized = sanitizeCaptureSourceUrl(page.origin + page.path);
    if (sanitized.origin !== page.origin || sanitized.path !== page.path || !page.path.startsWith("/") || page.path.startsWith("//")) {
      throw new Error(`Source page must contain only an origin and path: ${page.id}.`);
    }
  }
  let previousTimestamp = -Infinity;
  let hasSnapshot = false;
  for (const event of capture.events) {
    if (event.timestamp < previousTimestamp) throw new Error("Capture events must be ordered by timestamp.");
    previousTimestamp = event.timestamp;
    if (event.type === 5 && event.data && typeof event.data === "object" && !Array.isArray(event.data) && event.data.tag === "tourkit-document") {
      const payload = event.data.payload;
      if (!payload || typeof payload !== "object" || Array.isArray(payload) || typeof payload.documentId !== "string" || !pageIds.has(payload.documentId)) {
        throw new Error("Document marker references an unknown source page.");
      }
    }
    if (event.type === 2) {
      if (!event.data || typeof event.data !== "object" || Array.isArray(event.data) || !event.data.node) throw new Error("Full snapshot event is missing its document node.");
      hasSnapshot = true;
    }
  }
  if (!hasSnapshot) throw new Error("Capture needs at least one full DOM snapshot.");
  const duration = captureDuration(capture);
  const screenshotFrames = new Set(capture.steps.filter((step) => step.screenshot).map((step) => step.id));
  for (const step of capture.steps) {
    if (step.screenshotGuide && !screenshotFrames.has(step.screenshotGuide.frameStepId)) {
      throw new Error(`Screenshot guide references a missing frame: ${step.id}.`);
    }
    if (step.screenshotGuide?.hotspots?.some(({ destination }) => typeof destination === "string" && (destination === step.id || !stepIds.has(destination)))) {
      throw new Error(`Screenshot hotspot references an invalid destination: ${step.id}.`);
    }
    const replaced = new Set<number>();
    for (const rule of step.rules ?? []) {
      if (rule.kind === "hotspot") {
        if (!stepIds.has(rule.destination)) throw new Error("Unknown hotspot destination.");
      } else if ("node" in rule) {
        if (replaced.has(rule.node)) throw new Error("Choose one adapter per control.");
        replaced.add(rule.node);
      }
      if (rule.kind === "image" && !capture.assets?.some(asset => asset.id === rule.asset && asset.mime.startsWith("image/"))) throw new Error("Image fallback needs a bundled raster asset.");
    }
    if (step.finishOnSuccess && step.nextStepId) throw new Error("A step cannot both finish and route to another step.");
    if (step.action === "key" && !step.key) throw new Error("Keyboard actions require a key.");
    for (const destination of [step.nextStepId, step.condition?.otherwise, ...(step.links ?? []).map(link => link.stepId)]) {
      if (destination && !stepIds.has(destination)) throw new Error("Unknown branch destination " + destination);
    }
    if (step.condition?.operator === "minLength" && !/^\d{1,5}$/.test(step.condition.expected ?? "")) throw new Error("Enter a minimum length from 0 to 99999.");
    if (step.snapshotIndex !== undefined) {
      const snapshot = capture.events[step.snapshotIndex];
      if (snapshot?.type !== 2 || snapshot.timestamp - capture.events[0]!.timestamp !== step.atMs) {
        throw new Error("Invalid snapshot reference for step " + step.id);
      }
    }
    for (const point of [step.atMs, step.afterMs, step.screenshotAtMs]) {
      if (point !== undefined && point > duration + 1) throw new Error(`Step lies outside the recording: ${step.id}.`);
    }
    if (step.scene) {
      if (step.snapshotIndex === undefined) throw new Error(`A written step needs its own screen: ${step.id}.`);
      const answers = new Set(step.scene.answers?.map(answer => answer.nodeId));
      if (step.scene.kind === "question" && ![step.target, ...(step.links ?? []).map(link => link.target)].every(item => item && answers.has(item.nodeId))) {
        throw new Error(`A question route needs one of its answers: ${step.id}.`);
      }
    }
    if (step.afterMs !== undefined && step.afterMs < step.atMs) throw new Error(`Result precedes its action: ${step.id}.`);
    for (const documentId of [step.sourceDocumentId, step.target?.documentId, ...(step.links ?? []).map(l => l.target.documentId), ...(step.bindings ?? []).map(b => b.target.documentId)]) {
      if (documentId && !pageIds.has(documentId)) throw new Error(`Unknown source document in step: ${step.id}.`);
    }
  }
  for (const warning of capture.warnings) if (warning.stepId && !stepIds.has(warning.stepId)) throw new Error(`Warning references an unknown step: ${warning.stepId}.`);
  return capture;
}

export function serializeBrowserCapture(capture: BrowserCapturePackage, pretty = false): string {
  return JSON.stringify(parseBrowserCapture(capture), null, pretty ? 2 : undefined);
}

export { limitsFor as browserCaptureLimits };
