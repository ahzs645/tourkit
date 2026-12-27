import { parseBrowserCapture } from "../browser-capture/validation";
import type { BrowserCapturePackage, BrowserCaptureStep, BrowserCaptureTarget, JsonValue } from "../browser-capture/types";

/** Import another take under fresh document and step IDs. No original node can
 * inherit a variable or a target merely because rrweb reused its number. */
export function joinRecording(base: BrowserCapturePackage, take: BrowserCapturePackage, replace?: { id: string; from: string }): BrowserCapturePackage {
  if (take.viewport.width !== base.viewport.width || take.viewport.height !== base.viewport.height) throw new Error("Use the same recording viewport for both takes.");
  const origin = base.events[0]!.timestamp;
  const start = base.events.at(-1)!.timestamp + 10;
  const prefix = "take-" + crypto.randomUUID();
  const idMap = new Map(take.steps.map((step, index) => [step.id, prefix + "-" + index]));
  const docMap = new Map(take.pages?.map((page, index) => [page.id, prefix + "-doc-" + index]));
  const pages = take.pages?.length ? take.pages.map(page => ({ ...page, id: docMap.get(page.id)! }))
    : [{ id: prefix, origin: "https://capture.invalid", path: "/" }];
  const offset = start - origin;
  const indexOffset = base.events.length + 1;
  const events = [...base.events, { type: 5, timestamp: start, data: { tag: "tourkit-document", payload: { documentId: pages[0]!.id } } }];
  for (const event of take.events) {
    const data = event.data;
    let next = data;
    if (event.type === 5 && data && typeof data === "object" && !Array.isArray(data) && data.tag === "tourkit-document") {
      const documentId = (data.payload as { documentId: string }).documentId;
      next = { ...data, payload: { documentId: docMap.get(documentId)! } };
    }
    events.push({ ...event, timestamp: start + (event.timestamp - take.events[0]!.timestamp), data: next });
  }
  const target = (item: BrowserCaptureTarget) => ({ ...item, documentId: docMap.get(item.documentId ?? "") ?? pages[0]!.id });
  const imported = take.steps.map(item => {
    const step: BrowserCaptureStep = { ...item, id: idMap.get(item.id)!, atMs: item.atMs + offset, sourceDocumentId: docMap.get(item.sourceDocumentId ?? "") ?? pages[0]!.id };
    if (item.target) step.target = target(item.target);
    if (item.snapshotIndex !== undefined) step.snapshotIndex = indexOffset + item.snapshotIndex;
    if (item.afterMs !== undefined) step.afterMs = offset + item.afterMs;
    if (item.screenshotAtMs !== undefined) step.screenshotAtMs = offset + item.screenshotAtMs;
    if (item.nextStepId) step.nextStepId = idMap.get(item.nextStepId)!;
    if (item.condition?.otherwise) step.condition = { ...item.condition, otherwise: idMap.get(item.condition.otherwise)! };
    if (item.bindings) step.bindings = item.bindings.map(binding => ({ ...binding, target: target(binding.target) }));
    if (item.rules) step.rules = item.rules.map(rule => {
      if (rule.kind === "hotspot") return { ...rule, destination: idMap.get(rule.destination)! };
      if (rule.kind === "image") {
        const source = take.assets!.find(asset => asset.id === rule.asset)!;
        const same = base.assets?.find(asset => asset.url === source.url);
        const newAssets = take.assets!.filter(asset => !base.assets?.some(existing => existing.url === asset.url));
        return { ...rule, asset: same?.id ?? prefix + "-asset-" + ((base.assets?.length ?? 0) + newAssets.indexOf(source)) };
      }
      return rule;
    });
    if (item.links) step.links = item.links.map(link => ({ stepId: idMap.get(link.stepId)!, target: target(link.target) }));
    if (item.screenshotGuide) step.screenshotGuide = { ...item.screenshotGuide, frameStepId: idMap.get(item.screenshotGuide.frameStepId)!,
      ...(item.screenshotGuide.hotspots ? { hotspots: item.screenshotGuide.hotspots.map(hotspot => typeof hotspot.destination === "string" ? { ...hotspot, destination: idMap.get(hotspot.destination)! } : hotspot) } : {}) };
    return step;
  });
  // Edits follow their step. When one checkpoint is replaced, only its own edits apply.
  const editedStep = (id: string) => replace ? id === replace.from ? replace.id : undefined : idMap.get(id);
  const kept = replace ? { elements: base.elementEdits?.filter(edit => edit.stepId !== replace.id), texts: base.textEdits?.filter(edit => edit.stepId !== replace.id) }
    : { elements: base.elementEdits, texts: base.textEdits };
  const elementEdits = [
    // An edit that named no page meant the only page. Say so before adding more.
    ...(kept.elements ?? []).flatMap(edit => edit.stepId || edit.target.documentId ? [edit]
      : base.pages?.length ? [{ ...edit, target: { ...edit.target, documentId: base.pages[0]!.id } }]
      : base.steps.filter(step => step.id !== replace?.id).map((step, index) => ({ ...edit, id: prefix + "-base-" + edit.id.slice(0, 80) + "-" + index, stepId: step.id }))),
    ...(take.elementEdits ?? []).flatMap((edit, index) => {
      const stepId = edit.stepId && editedStep(edit.stepId);
      if (edit.stepId && !stepId) return [];
      return [{ ...edit, id: prefix + "-edit-" + index, target: target(edit.target), ...(stepId ? { stepId } : {}) }];
    }),
  ];
  const textEdits = [...(kept.texts ?? []), ...(take.textEdits ?? []).flatMap(edit => {
    const stepId = editedStep(edit.stepId);
    return stepId ? [{ ...edit, stepId, target: target(edit.target) }] : [];
  })];
  const assets = [...(base.assets ?? [])];
  for (const asset of take.assets ?? []) {
    const duplicate = assets.find(existing => existing.url === asset.url);
    if (duplicate && duplicate.dataUrl !== asset.dataUrl) throw new Error("A resource changed between recordings. Capture both paths with the same assets.");
    if (!duplicate) assets.push({ ...asset, id: prefix + "-asset-" + assets.length });
  }
  const last = base.steps.findLastIndex(item => !item.disabled);
  let steps = replace ? base.steps.map(original => {
    if (original.id !== replace.id) return original;
    const replacement = imported.find(step => step.id === idMap.get(replace.from));
    if (!replacement) throw new Error("Select a replacement step.");
    const { links, bindings, condition, nextStepId, finishOnSuccess, variable, disabled, value, ...state } = replacement;
    // Only one checkpoint is imported. Other steps of this take cannot be destinations.
    if (state.rules) state.rules = state.rules.filter(rule=>rule.kind!=="hotspot");
    const result = { ...state, id: original.id, title: original.title, instruction: original.instruction };
    return { ...result, ...Object.fromEntries(["condition", "variable", "value", "nextStepId", "finishOnSuccess", "disabled"].filter(key => key in original).map(key => [key, original[key as keyof BrowserCaptureStep]])) };
  }) : [...base.steps.map((step, index) => {
    // An appended take is a separate path until explicitly linked. Preserve
    // completion of the old path if it used to end by falling off the array.
    if (index === last && !step.nextStepId) return { ...step, finishOnSuccess: true };
    return step;
  }), ...imported];
  if (replace) {
    // The replaced step may have lost its screenshot, and the take's other steps were not imported.
    const ids = new Set(steps.map(step => step.id));
    const frames = new Set(steps.filter(step => step.screenshot).map(step => step.id));
    steps = steps.map(({ screenshotGuide: guide, ...step }) => {
      if (!guide) return step;
      const frameStepId = guide.frameStepId === idMap.get(replace.from) ? replace.id : guide.frameStepId;
      if (!frames.has(frameStepId)) return step;
      const hotspots = guide.hotspots?.map(({ destination, ...hotspot }) => destination === undefined || typeof destination === "string" && !ids.has(destination) ? hotspot : { ...hotspot, destination });
      return { ...step, screenshotGuide: { ...guide, frameStepId, ...(hotspots ? { hotspots } : {}) } };
    });
  }
  const warnings = [...base.warnings, ...take.warnings.map(({ code, message }) => ({ code, message })),
    { code: "joined", message: "Review the joined steps and relink changed controls. Both full recording histories remain in the editable file. Services come from the original lesson." }];
  return parseBrowserCapture({ ...base, events, steps, warnings, assets,
    ...(base.elementEdits || elementEdits.length ? { elementEdits } : {}), ...(base.textEdits || textEdits.length ? { textEdits } : {}), pages: [...(base.pages ?? []), ...pages], updatedAt: new Date().toISOString(), privacy: { mode: "unreviewed" } });
}

/** Produce a shareable copy. Pixel content cannot be searched as text, so
 * omit images, styles with embedded bytes and all screenshot backups. */
export function redactRecording(source: BrowserCapturePackage, phrase: string) {
  if (!phrase.trim()) throw new Error("Enter text to remove.");
  const scrub = (value: JsonValue): JsonValue => {
    if (typeof value === "string") {
      if (/data:[^,]*base64,/i.test(value)) return "";
      return value.replaceAll(phrase, "[removed]");
    }
    if (Array.isArray(value)) return value.map(scrub);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrub(v)]));
    return value;
  };
  const cleaned = scrub(JSON.parse(JSON.stringify({ ...source, assets: [],
    ...(source.elementEdits ? { elementEdits: source.elementEdits.map(({ image, ...edit }) => edit) } : {}),
    steps: source.steps.map(({ screenshot, screenshotAtMs, screenshotGuide, ...step }) => ({ ...step, rules: step.rules?.filter(rule => rule.kind !== "image") })) })));
  const result = parseBrowserCapture({ ...(cleaned as object), privacy: { mode: "unreviewed" }, updatedAt: new Date().toISOString() });
  if (JSON.stringify(result).includes(phrase)) throw new Error("This text is part of the recording structure. Use a different phrase or re-record.");
  return result;
}
