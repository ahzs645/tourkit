import { installAdapters } from "./reconstruction/adapters";
import { practiceState, commitRules, interpolate } from "./reconstruction/rules";
import { destination, entryStep, fieldValue, practiceRoutes } from "./practice";
import { controlSelector, resolveTarget, targetDetails } from "./targets";
import { NOT_QUITE, UNAVAILABLE_CONTROL, WRONG_ANSWER } from "./messages";
import { checkpointEvents, checkpointIndex } from "./checkpoint";
import type { CaptureMove } from "./results";
import type { BrowserCaptureAction, BrowserCaptureEvent, BrowserCapturePackage, BrowserCaptureStep, BrowserCaptureTarget, BrowserCaptureTextEdit } from "./types";
import { parseBrowserCapture } from "./validation";
import { applyCapturedElementEdits } from "./element-edits";
import { BROWSER_CAPTURE_CSP, sanitizeCaptureEventsForReplay } from "./sanitize";

/** Structural adapter: the core entry point does not import or bundle rrweb. */
export interface BrowserCaptureReplayer {
  iframe: HTMLIFrameElement;
  pause(atMs?: number): void;
  destroy(): void;
  enableInteract?(): void;
  getMirror(): { getNode(id: number): Node | null; getId(node: Node): number };
}

export interface BrowserCaptureObservedAction {
  type: BrowserCaptureAction;
  target?: BrowserCaptureTarget;
  value?: string;
}

export interface BrowserCaptureReplayOptions {
  capture: BrowserCapturePackage;
  root: HTMLElement;
  viewport?: Pick<BrowserCapturePackage["viewport"], "width" | "height">;
  createReplayer: (events: BrowserCaptureEvent[], options: Record<string, unknown>) => BrowserCaptureReplayer;
  autoAdvance?: boolean;
  editing?: boolean;
  onFiles?: (files: ReadonlyMap<string,string>) => void;
  onReady?: () => void;
  onStepChange?: (index: number, step: BrowserCaptureStep | undefined) => void;
  onAction?: (action: BrowserCaptureObservedAction) => void;
  onWarning?: (message: string) => void;
  /** Practice did, or failed to do, what a scored step asks for. */
  onAttempt?: (step: BrowserCaptureStep, right: boolean) => void;
  /** What the learner did in Practice: answers, first tries and where they led. */
  onMove?: (move: CaptureMove) => void;
  onComplete?: (step: BrowserCaptureStep | undefined) => void;
}

export interface BrowserCaptureRect { x: number; y: number; left: number; top: number; width: number; height: number; right: number; bottom: number }

export interface BrowserCaptureReplayController {
  ready: Promise<void>;
  seekStep(index: number): void;
  whenSettled(): Promise<void>;
  findText(query: string, replacement: string, limit: number): (BrowserCaptureTextEdit & { before: string })[];
  next(): void;
  back(): void;
  retry(): void;
  canGoBack(): boolean;
  reset(): void;
  getCurrentStep(): BrowserCaptureStep | undefined;
  getCurrentIndex(): number;
  isComplete(): boolean;
  setAutoAdvance(enabled: boolean): void;
  getTargetElement(): Element | null;
  getTargetRect(): BrowserCaptureRect | null;
  getElementRect(target: BrowserCaptureTarget): BrowserCaptureRect | null;
  getDocument(): Document | null;
  pickTarget(element: Element): BrowserCaptureTarget | undefined;
  beginTargetPicking(callback: (target: BrowserCaptureTarget, element: Element) => void): void;
  endTargetPicking(): void;
  getVariables(): Record<string, string>;
  destroy(): void;
}

type StoredValue = { nodeId: number; documentId: string; value: string; checked?: boolean; selected?: number };
function isElement(node: Node | null | undefined): node is Element { return node?.nodeType === 1; }

export function createBrowserCaptureReplay(options: BrowserCaptureReplayOptions): BrowserCaptureReplayController {
  const capture = parseBrowserCapture(options.capture);
  const viewport = options.viewport ?? capture.viewport;
  const events = sanitizeCaptureEventsForReplay(capture.events, capture.assets);
  const root = options.root;
  const owner = root.ownerDocument;
  const hostWindow = owner.defaultView;
  if (!hostWindow) throw new Error("Replay needs a browser document.");
  const frame = owner.createElement("iframe");
  frame.title = `${capture.title} — captured interface`;
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.style.cssText = `display:block;border:0;width:${viewport.width}px;height:${viewport.height}px;transform-origin:top left;`;
  const priorStyles = { position: root.style.position, height: root.style.height, overflow: root.style.overflow };
  root.style.position ||= "relative";
  root.style.overflow = "hidden";
  let replayer: BrowserCaptureReplayer | undefined;
  let index = entryStep(capture);
  const history: number[] = [];
  const state = practiceState();
  const variables = state.variables;
  let uninstall: (() => void) | undefined;
  let destroyed = false;
  let seeking = false;
  let pick: ((target: BrowserCaptureTarget, element: Element) => void) | undefined;
  let scale = 1;
  let complete = false;
  let autoAdvance = options.autoAdvance !== false;
  let stage: HTMLDivElement | undefined;
  let activeDocumentId: string | undefined;
  let seekGeneration = 0;
  let seekSettled = Promise.resolve();
  let finishSeek: (() => void) | undefined;
  let cleanups: (() => void)[] = [];
  const values = new Map<string, StoredValue>();
  let resolveReady!: () => void;
  let rejectReady!: (reason: Error) => void;
  const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  // Destroy-before-load is normal in React strict mode; callers may still await ready.
  void ready.catch(() => {});
  const step = () => capture.steps[index];
  const attempt = (right: boolean) => { if (autoAdvance && step()?.scored) options.onAttempt?.(step()!, right); };
  /** The answer that was clicked. Next has none, even where it passes the right one. */
  let chosen: number | undefined;
  const moved = (right: boolean, to?: number) => {
    const current = step();
    if (!autoAdvance || !current) return;
    options.onMove?.({ step: current.id, ...(current.scored ? { right } : {}), ...(chosen === undefined ? {} : { answer: chosen }),
      ...(to === undefined ? {} : { to: capture.steps[to]?.id ?? null }) });
  };
  /** A try that leaves the learner where they are. */
  const missed = () => { attempt(false); if (step()?.scored || step()?.scene?.kind === "question") moved(false); };
  const documentAt = (end: number) => {
    let identity: string | undefined;
    let explicitIdentity = false;
    for (let i = 0; i <= end; i++) {
      const event = capture.events[i]!;
      const data = event.data && typeof event.data === "object" && !Array.isArray(event.data) ? event.data : undefined;
      if (event.type === 5 && data?.tag === "tourkit-document" && data.payload && typeof data.payload === "object" && !Array.isArray(data.payload) && typeof data.payload.documentId === "string") { identity = data.payload.documentId; explicitIdentity = true; }
      if (!explicitIdentity && event.type === 4 && typeof data?.href === "string") {
        try {
          const url = new URL(data.href);
          const page = capture.pages?.find((candidate) => candidate.origin === url.origin && candidate.path === url.pathname);
          if (page) identity = page.id;
        } catch { /* Source metadata is optional. */ }
      }
    }
    return identity;
  };
  const documentId = () => activeDocumentId ?? step()?.sourceDocumentId ?? step()?.target?.documentId ?? capture.pages?.[0]?.id ?? "default";
  const getDocument = () => replayer?.iframe.contentDocument ?? null;

  function resize() {
    scale = Math.min(1, (root.clientWidth || viewport.width) / viewport.width);
    frame.style.transform = `scale(${scale})`;
    root.style.height = `${viewport.height * scale}px`;
  }
  const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : undefined;
  resizeObserver?.observe(root);
  hostWindow.addEventListener("resize", resize);

  function pickTarget(element: Element): BrowserCaptureTarget | undefined {
    if (!replayer) return undefined;
    const mirror = replayer.getMirror();
    let current: Element | null = element;
    while (current) {
      const nodeId = mirror.getId(current);
      if (nodeId >= 0) {
        const describedLabel = (current.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean).map((id) => current!.ownerDocument.getElementById(id)?.textContent ?? "").join(" ").trim();
        const fieldLabels = "labels" in current && (current as HTMLInputElement).labels ? Array.from((current as HTMLInputElement).labels!).map((label) => label.textContent ?? "").join(" ").trim() : "";
        const label = (current.getAttribute("aria-label") || describedLabel || fieldLabels || current.getAttribute("title") || current.textContent || current.tagName.toLowerCase()).trim().slice(0, 500);
        return { ...targetDetails(current, node => mirror.getId(node), getDocument()!), nodeId, ...(documentId() === "default" ? {} : { documentId: documentId() }), label };
      }
      current = current.parentElement;
    }
    return undefined;
  }

  function storeValue(element: Element, target: BrowserCaptureTarget | undefined): string | undefined {
    const value = fieldValue(element);
    if (!target || value === undefined) return;
    const field = element as HTMLInputElement;
    const record: StoredValue = { nodeId: target.nodeId, documentId: documentId(), value };
    if (["checkbox", "radio"].includes(field.type)) record.checked = field.checked;
    if (element.tagName === "SELECT") record.selected = (element as HTMLSelectElement).selectedIndex;
    values.set(documentId() + ":" + target.nodeId, record);
    const name = step()?.variable;
    if (name && getTargetElement() === element) variables.set(name, value);
    return value;
  }

  function resolve(target?: BrowserCaptureTarget): Element | null {
    const doc = getDocument();
    if (!target || !doc || !replayer || (target.documentId && target.documentId !== documentId())) return null;
    return resolveTarget(target, doc, replayer.getMirror());
  }

  function restoreValues() {
    if (!replayer) return;
    for (const value of values.values()) {
      if (value.documentId !== documentId()) continue;
      const node = replayer.getMirror().getNode(value.nodeId);
      if (!isElement(node) || fieldValue(node) === undefined) continue;
      const field = node as HTMLInputElement;
      if (value.checked !== undefined) field.checked = value.checked;
      else if (value.selected !== undefined) (node as HTMLSelectElement).selectedIndex = value.selected;
      else field.value = value.value;
    }
    for (const binding of step()?.bindings ?? []) {
      const element = resolve(binding.target);
      if (!element || element.childElementCount || !element.matches("span,div,p,td,th,li,strong,small,h1,h2,h3,h4,h5,h6,button,label,output,em,b,dd,dt,a")) {
        options.onWarning?.("A display binding needs a text-only label. Select a new label in Studio.");
        continue;
      }
      const names = [...binding.template.matchAll(/\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/g)];
      if (names.every(match => variables.has(match[1]!))) {
        try { element.textContent = interpolate(binding.template, variables); }
        catch { options.onWarning?.("The result is too long to display."); }
      }
    }
  }

  function getTargetElement(): Element | null {
    const element = complete ? null : resolve(step()?.target);
    const replacement = element?.nextElementSibling;
    return replacement?.hasAttribute("data-tourkit-adapter") ? replacement : element;
  }

  function matches(element: Element, action: BrowserCaptureAction, value?: string): boolean {
    const current = step();
    if (!current || current.disabled || complete) return false;
    const expected = getTargetElement();
    if (current.target && (!expected || !(expected === element || expected.contains(element)))) return false;
    const actionMatches = current.action === action || (current.action === "navigate" && action === "click") || (current.action === "input" && action === "change");
    if (!actionMatches) return false;
    if (current.action === "input" && action === "input") return false;
    return current.value === undefined || current.value === value;
  }

  function observe(event: Event) {
    if (destroyed || (seeking && event.type === "scroll")) return;
    const original = event.composedPath()[0] ?? event.target;
    const element = isElement(original as Node) ? original as Element : (original as Document)?.documentElement;
    if (!element || element.closest("[data-tourkit-adapter]")) return;
    if (event.type === "click" && element.closest('a,input[type=file],button[type=submit]')) event.preventDefault();
    const target = pickTarget(element);
    if (pick && event.type === "click") {
      event.preventDefault(); event.stopImmediatePropagation();
      const selectedNode = target && replayer?.getMirror().getNode(target.nodeId);
      if (target && isElement(selectedNode)) pick(target, selectedNode);
      return;
    }
    const type = event.type as BrowserCaptureAction;
    const value = ["input", "change"].includes(type) ? storeValue(element, target) : undefined;
    options.onAction?.({ type, target, ...(value === undefined ? {} : { value }) });
    if (!autoAdvance || complete) return;
    chosen = type === "click" ? step()?.scene?.answers?.find(answer => replayer?.getMirror().getNode(answer.nodeId)?.contains(element))?.nodeId : undefined;
    if (matches(element, type, value)) { next(); return; }
    if (type === "click") {
      for (const link of step()?.links ?? []) {
        if (!resolve(link.target)?.contains(element)) continue;
        const to = capture.steps.findIndex(candidate => candidate.id === link.stepId && !candidate.disabled);
        if (to >= 0) { attempt(false); moved(false, to); return visit(to); }
      }
      if (element.closest(controlSelector) && !getTargetElement()?.contains(element)) {
        missed();
        options.onWarning?.(step()?.scene || step()?.scored ? NOT_QUITE : UNAVAILABLE_CONTROL);
      }
    } else if (type === "change" && step()?.value !== undefined && getTargetElement() === element) {
      missed();
      options.onWarning?.(WRONG_ANSWER);
    }
  }

  function bindDocuments() {
    for (const cleanup of cleanups) cleanup();
    cleanups = [];
    const visited = new Set<Document>();
    function bind(doc: Document) {
      if (visited.has(doc)) return;
      visited.add(doc);
      for (const name of ["click", "input", "change", "scroll"]) {
        doc.addEventListener(name, observe, true);
        cleanups.push(() => doc.removeEventListener(name, observe, true));
      }
      const stopSubmit = (event: Event) => event.preventDefault();
      doc.addEventListener("submit", stopSubmit, true);
      cleanups.push(() => doc.removeEventListener("submit", stopSubmit, true));
      const onEnter = (event: KeyboardEvent) => {
        if (destroyed || complete) return;
        const source = event.composedPath()[0] as Element;
        if (autoAdvance && step()?.action === "key" && step()?.key === event.key && isElement(source) && matches(source, "key")) {
          event.preventDefault();
          options.onAction?.({ type: "key", target: pickTarget(source) });
          next();
          return;
        }
        if (event.key === "Enter" && step()?.action === "input" && isElement(source)) {
          event.preventDefault();
          const element = source;
          const value = storeValue(element, pickTarget(element));
          if (autoAdvance && matches(element, "change", value)) next();
          else if (autoAdvance && getTargetElement() === element) { missed(); options.onWarning?.(WRONG_ANSWER); }
        }
      };
      doc.addEventListener("keydown", onEnter, true);
      cleanups.push(() => doc.removeEventListener("keydown", onEnter, true));
      for (const nested of doc.querySelectorAll("iframe")) {
        try { if (nested.contentDocument) bind(nested.contentDocument); } catch { /* Opaque frames remain inert. */ }
      }
    }
    const doc = getDocument();
    if (doc) bind(doc);
  }

  /** Every seek builds a new replay document, so edits never need undoing. */
  function applyEdits() {
    const mirror = replayer?.getMirror();
    if (!mirror) return;
    const applies = (edit: { stepId?: string; target: BrowserCaptureTarget }) =>
      (!edit.stepId || edit.stepId === step()?.id) && (!edit.target.documentId || edit.target.documentId === documentId());
    // Page-wide edits come first so an edit for this step wins.
    const edits = (capture.elementEdits ?? []).filter(applies)
      .sort((left, right) => Number(Boolean(left.stepId)) - Number(Boolean(right.stepId)));
    applyCapturedElementEdits(edits, (id) => mirror.getNode(id));
    for (const edit of (capture.textEdits ?? []).filter(applies)) {
      const text = mirror.getNode(edit.nodeId);
      if (text?.nodeType === 3 && text.parentNode === mirror.getNode(edit.target.nodeId)) text.nodeValue = edit.text;
    }
  }

  function seek(atMs: number) {
    if (!stage || destroyed) return;
    uninstall?.();
    uninstall = undefined;
    seeking = true;
    const generation = ++seekGeneration;
    finishSeek?.();
    seekSettled = new Promise((resolve) => { finishSeek = resolve; });
    const end = checkpointIndex(events, atMs, complete ? undefined : step());
    activeDocumentId = documentAt(end);
    const { timeline, offset } = checkpointEvents(events, end, capture.viewport);
    // Rebuild independently. rrweb optimizes consecutive seeks by skipping
    // events it has already played, which otherwise retains learner edits on Reset.
    for (const cleanup of cleanups) cleanup();
    cleanups = [];
    replayer?.destroy();
    replayer = options.createReplayer(timeline, {
      root: stage, mouseTail: false, showWarning: false, showDebug: false,
      skipInactive: false, triggerFocus: false, UNSAFE_replayCanvas: false,
    });
    replayer.iframe.setAttribute("sandbox", "allow-same-origin");
    replayer.iframe.style.border = "0";
    replayer.iframe.style.display = "block";
    if (options.viewport) {
      replayer.iframe.style.width = `${viewport.width}px`;
      replayer.iframe.style.height = `${viewport.height}px`;
    }
    replayer.pause(offset);
    replayer.iframe.setAttribute("sandbox", "allow-same-origin");
    replayer.enableInteract?.();
    restoreValues();
    bindDocuments();
    if (!options.editing && step()?.rules?.length && !complete) {
      uninstall = installAdapters(step()!.rules!, {
        state, assets: capture.assets ?? [], resolve: nodeId => resolve({ nodeId }),
        notify: message => options.onWarning?.(message),
        isActive: () => !destroyed && generation === seekGeneration && autoAdvance && !complete,
        go(id) {
          const to = capture.steps.findIndex(candidate => candidate.id === id && !candidate.disabled);
          if (to >= 0) { chosen = undefined; moved(false, to); visit(to); }
          else options.onWarning?.("This destination is unavailable.");
        },
        changed(node) {
          options.onFiles?.(new Map(state.files));
          restoreValues();
          if (step()?.target?.nodeId === node && step()?.action !== "continue") next();
        },
      });
    }
    // Replay may flush mutations in a microtask. Ignore restoration-generated events.
    hostWindow!.requestAnimationFrame(() => hostWindow!.requestAnimationFrame(() => {
      if (destroyed || generation !== seekGeneration) return;
      applyEdits();
      restoreValues();
      bindDocuments();
      const focusId = step()?.focusNodeId;
      const focus = focusId === undefined ? null : replayer?.getMirror().getNode(focusId);
      if (autoAdvance && !complete && isElement(focus) && focus.matches("button,input,textarea,select,a,[tabindex]")) (focus as HTMLElement).focus({ preventScroll: true });
      seeking = false;
      finishSeek?.();
      finishSeek = undefined;
      if (!complete && step()?.target && !measureElement(getTargetElement())) options.onWarning?.(`The target for “${step()!.title}” is not present at this checkpoint. Select a new target or adjust the checkpoint.`);
    }));
  }

  function go(nextIndex: number) {
    if (!Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex >= capture.steps.length) throw new Error("Step index is outside the recording.");
    index = nextIndex;
    complete = false;
    seek(step()!.atMs);
    options.onStepChange?.(index, step());
  }
  function seekStep(nextIndex: number) {
    history.length = 0;
    go(nextIndex);
  }
  function visit(to: number) {
    if (to !== index) history.push(index);
    if (history.length > 2000) history.shift();
    go(to);
  }
  function next() {
    if (complete || index < 0) return;
    const current = step()!;
    if (autoAdvance && ["input", "change"].includes(current.action)) {
      const element = getTargetElement();
      const adapter = current.rules?.find(rule => "node" in rule && "variable" in rule && rule.node === current.target?.nodeId);
      const value = adapter && "variable" in adapter ? variables.get(adapter.variable) : element ? storeValue(element, current.target) : undefined;
      if (current.variable && value !== undefined) variables.set(current.variable,value);
      if (current.value !== undefined && value !== current.value) {
        missed();
        options.onWarning?.(WRONG_ANSWER);
        return;
      }
    }
    const route = destination(capture.steps, index, variables, autoAdvance);
    attempt(!route.blocked && !route.message);
    if (!route.blocked && !route.message && autoAdvance && current.rules) {
      try { commitRules(current.rules, state); }
      catch (error) { options.onWarning?.(error instanceof Error ? error.message : "The exercise could not apply this change."); return; }
    }
    if (!route.blocked) {
      moved(!route.message, route.index);
      if (route.index >= 0) visit(route.index);
      else {
        complete = true;
        if (step()?.afterMs !== undefined) seek(step()!.afterMs!);
        options.onComplete?.(step());
      }
    } else if (current.scored) moved(false);
    if (route.message) options.onWarning?.(route.message);
  }
  /** Where Back goes in a run that opened here: in Practice, only to a step that leads here. */
  function stepBefore() {
    const { steps } = capture;
    if (autoAdvance && index === entryStep(capture)) return -1;
    for (let at = index - 1; at >= 0; at--) if (!steps[at]!.disabled && (!autoAdvance || practiceRoutes(steps, at).includes(index))) return at;
    return -1;
  }
  function back() {
    const prior = history.pop() ?? stepBefore();
    if (prior >= 0) go(prior);
  }
  function retry() {
    const current = step();
    if (!current) return;
    if (current.target) values.delete(documentId() + ":" + current.target.nodeId);
    if (current.variable) variables.delete(current.variable);
    for (const rule of current.rules ?? []) if ("node" in rule && "variable" in rule) {
      variables.delete(rule.variable);
      if (rule.kind === "upload") variables.delete(rule.variable + "_content");
    }
    go(index);
  }
  function reset() {
    history.length = 0;
    variables.clear();
    state.tables.clear();
    state.files.clear();
    options.onFiles?.(new Map());
    values.clear();
    pick = undefined;
    complete = false;
    const first = entryStep(capture);
    if (first >= 0) seekStep(first); else seek(0);
  }

  function measureElement(element: Element | null): BrowserCaptureRect | null {
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height || element.ownerDocument.defaultView?.getComputedStyle(element).visibility === "hidden") return null;
    let x = rect.left;
    let y = rect.top;
    let measuredWidth = rect.width;
    let measuredHeight = rect.height;
    let doc: Document | null = element.ownerDocument;
    // rrweb can reconstruct nested frames. Accumulate their origins to our outer frame.
    while (doc && doc !== frame.contentDocument) {
      const embedding: Element | null | undefined = doc.defaultView?.frameElement;
      if (!embedding) break;
      const offset = embedding.getBoundingClientRect();
      const htmlEmbedding = embedding as HTMLElement;
      const frameScaleX = htmlEmbedding.offsetWidth ? offset.width / htmlEmbedding.offsetWidth : 1;
      const frameScaleY = htmlEmbedding.offsetHeight ? offset.height / htmlEmbedding.offsetHeight : 1;
      x = offset.left + (x + htmlEmbedding.clientLeft) * frameScaleX;
      y = offset.top + (y + htmlEmbedding.clientTop) * frameScaleY;
      measuredWidth *= frameScaleX; measuredHeight *= frameScaleY;
      doc = embedding.ownerDocument;
    }
    const frameRect = frame.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const left = frameRect.left - rootRect.left + x * scale;
    const top = frameRect.top - rootRect.top + y * scale;
    const width = measuredWidth * scale;
    const height = measuredHeight * scale;
    return { x: left, y: top, left, top, width, height, right: left + width, bottom: top + height };
  }

  function getElementRect(target: BrowserCaptureTarget): BrowserCaptureRect | null {
    if (target.documentId && target.documentId !== documentId()) return null;
    const element = replayer?.getMirror().getNode(target.nodeId);
    return isElement(element) ? measureElement(element) : null;
  }

  function findText(query: string, replacement: string, limit: number) {
    const current = step();
    const mirror = replayer?.getMirror();
    const body = getDocument()?.body;
    const matches: (BrowserCaptureTextEdit & { before: string })[] = [];
    if (!current || !mirror || !body || !query || seeking) return matches;
    const roots: (HTMLElement | ShadowRoot)[] = [body];
    for (const root of roots) {
      const walker = root.ownerDocument.createTreeWalker(root, 5);
      let node: Node | null;
      while (matches.length < limit && (node = walker.nextNode())) {
        if (isElement(node)) {
          if (node.shadowRoot) roots.push(node.shadowRoot);
          if (node.tagName === "IFRAME" && node.getClientRects().length) {
            try {
              const nested = (node as HTMLIFrameElement).contentDocument?.body;
              if (nested) roots.push(nested);
            } catch { /* Opaque frames have no editable content. */ }
          }
          continue;
        }
        const before = node.nodeValue ?? "";
        const element = node.parentElement;
        if (!before.includes(query) || !element || !element.getClientRects().length ||
          element.closest("script,style,noscript,textarea,option,[contenteditable]:not([contenteditable=false])") ||
          element.ownerDocument.defaultView?.getComputedStyle(element).visibility !== "visible") continue;
        const target = pickTarget(element);
        const nodeId = mirror.getId(node);
        const text = before.replaceAll(query, () => replacement);
        if (target?.nodeId === mirror.getId(element) && nodeId >= 0 && text !== before) {
          const { label: _label, ...identity } = target;
          matches.push({ stepId: current.id, target: identity, nodeId, before, text });
        }
      }
      if (matches.length >= limit) break;
    }
    return matches;
  }

  const loadTimeout = hostWindow.setTimeout(() => rejectReady(new Error("The isolated replay document did not load.")), 15_000);
  frame.addEventListener("load", () => {
    if (destroyed || replayer) return;
    try {
      const doc = frame.contentDocument;
      if (!doc) throw new Error("Cannot access the isolated replay document.");
      stage = doc.createElement("div");
      doc.body.appendChild(stage);
      seek(step()?.atMs ?? 0);
      hostWindow.clearTimeout(loadTimeout);
      resolveReady();
      options.onReady?.();
      options.onStepChange?.(index, step());
    } catch (error) {
      hostWindow.clearTimeout(loadTimeout);
      const failure = error instanceof Error ? error : new Error("Cannot replay this capture.");
      rejectReady(failure); options.onWarning?.(failure.message);
    }
  });
  // This policy exists before constructing the engine or inserting captured nodes.
  frame.srcdoc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${BROWSER_CAPTURE_CSP.replace(/"/g, "&quot;")}"><style>html,body{margin:0;padding:0;overflow:hidden;background:#fff}</style></head><body></body></html>`;
  root.appendChild(frame);
  resize();

  return {
    ready, seekStep, whenSettled: () => seekSettled, findText, next: () => { chosen = undefined; next(); }, back, retry, canGoBack: () => history.length > 0 || (index > entryStep(capture) && stepBefore() >= 0), reset, getCurrentStep: step, getCurrentIndex: () => index, isComplete: () => complete,
    setAutoAdvance: (enabled) => { autoAdvance = enabled; },
    getTargetElement, getTargetRect: () => measureElement(getTargetElement()), getElementRect, getDocument, pickTarget,
    beginTargetPicking: (callback) => { pick = callback; }, endTargetPicking: () => { pick = undefined; },
    getVariables: () => ({ ...Object.fromEntries([...values].map(([key, entry]) => [key, entry.value])), ...Object.fromEntries(variables) }),
    destroy() {
      if (destroyed) return;
      destroyed = true; ++seekGeneration; uninstall?.(); finishSeek?.();
      hostWindow.clearTimeout(loadTimeout); rejectReady(new Error("Replay was closed before loading."));
      for (const cleanup of cleanups) cleanup();
      resizeObserver?.disconnect(); hostWindow.removeEventListener("resize", resize);
      replayer?.destroy(); frame.remove();
      Object.assign(root.style, priorStyles);
      variables.clear();
      values.clear();
    },
  };
}
