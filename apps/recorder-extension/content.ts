import { targetDetails } from "../../browser-capture/targets";
import { record } from "@rrweb/record";
import type { BrowserCaptureEvent } from "../../browser-capture/types";
import { CHANNEL, FORM_VALUE_SELECTOR, MASKED_TEXT_SELECTOR, PRIVATE_SELECTOR, PROTECTED_INPUT_SELECTOR, masksFormValues, type RecorderSettings, type Rect, type ScreenshotPreparation } from "./protocol";
import { createCapturePrivacyState, privatizeEvent, privateResourceKey, rewriteCss, safeSource } from "./privacy";

declare global { interface Window { __tourkitRecorderInstalled?: boolean } }

// rrweb seeks to events strictly before the requested time. Give events that
// arrive in the same millisecond distinct timestamps so checkpoints stay ordered.
const EVENT_TICK_MS = 1 / 1024;

function shadowRootFor(element: Element): ShadowRoot | null {
  // DOM queries also return SVG and MathML elements, which chrome.dom rejects.
  if (element instanceof HTMLElement) {
    return element.shadowRoot ?? chrome.dom?.openOrClosedShadowRoot(element) ?? null;
  }
  return element.shadowRoot;
}

function installRecorder() {
  if (window.__tourkitRecorderInstalled || window.top !== window) return;
  window.__tourkitRecorderInstalled = true;
  let stopRecord: (() => void) | undefined;
  let sessionId = "";
  let documentId = "";
  let settings: RecorderSettings;
  let sequence = 0;
  let segmentId = "";
  let starting: Promise<void> | undefined;
  let events: BrowserCaptureEvent[] = [];
  let sendChain: Promise<unknown> = Promise.resolve();
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  let afterTimer: ReturnType<typeof setTimeout> | undefined;
  let maxAfterTimer: ReturnType<typeof setTimeout> | undefined;
  let observer: MutationObserver | undefined;
  let revision = 0;
  let currentStepId: string | undefined;
  let screenshotCandidate: { stepId: string; revision: number; width: number; height: number } | undefined;
  let lastEventAt = 0;
  let lastInput: { target: EventTarget | null; at: number; stepId: string } | undefined;
  let indicator: HTMLDivElement | undefined;
  let prepared: ScreenshotPreparation | undefined;
  let preparingStop = false;
  let privacyState = createCapturePrivacyState();
  const assets = new Set<string>();
  const blockedResourceKeys = new Set<string>();
  const assetRequests = new Set<Promise<unknown>>();
  const warned = new Set<string>();
  const blockedHosts = new Set<Element>();
  const listeners: Array<() => void> = [];

  const send = (message: Record<string, unknown>) => chrome.runtime.sendMessage({ channel: CHANNEL, sessionId, documentId, ...message });
  function report(code: string, message: string) {
    if (warned.has(code)) return;
    warned.add(code);
    void send({ type: "warning", code, message }).catch(() => {});
  }
  const maskedTextSelector = () => `${MASKED_TEXT_SELECTOR}${masksFormValues(settings) ? ",[contenteditable]" : ""}`;
  const privateSelector = () => `${PRIVATE_SELECTOR}${settings.privateSelector ? `,${settings.privateSelector}` : ""}`;
  // Step titles quote visible text. Text a learner typed must not reach them.
  const privateTextSelector = () => `${privateSelector()},${maskedTextSelector()}${masksFormValues(settings) ? ",textarea" : ""}`;
  function isPrivate(element: Element): boolean {
    const selectors = `${privateSelector()},${maskedTextSelector()},${PROTECTED_INPUT_SELECTOR}`;
    try {
      if (element.closest(selectors)) return true;
      let root = element.getRootNode();
      while (root instanceof ShadowRoot) {
        if (root.host.closest(selectors)) return true;
        root = root.host.getRootNode();
      }
    } catch { return true; }
    return false;
  }
  function inspectOpaqueContent() {
    for (const frame of document.querySelectorAll("iframe,frame")) {
      try {
        const child = (frame as HTMLIFrameElement).contentDocument;
        if (!child || !child.documentElement) throw new Error("opaque");
        report("nested-frame", "Check the reconstructed frame before sharing. Record important actions inside it separately or link to a recorded outcome. Frame pixels are masked.");
      } catch {
        frame.setAttribute("data-tourkit-capture-blocked", ""); blockedHosts.add(frame);
        report("opaque-frame", "A cross-origin or restricted frame was excluded and covered in screenshots. Record its site separately if this content is part of the tutorial.");
      }
    }
    // rrweb captures open roots. Chrome can see closed roots, but this adapter
    // deliberately marks them rather than claiming to reconstruct their contents.
    for (const element of document.querySelectorAll("*")) {
      if (element === indicator || indicator?.contains(element)) continue;
      if (!element.shadowRoot && shadowRootFor(element)) {
        element.setAttribute("data-tourkit-capture-blocked", ""); blockedHosts.add(element);
        report("closed-shadow-root", "A closed Shadow DOM component was replaced with a placeholder. Its pixels are masked in screenshots.");
      }
    }
    if (document.querySelector('input[type=file], a[download]')) report("file-transfer", "Uploads and downloads need an authored sample outcome. No local file is captured.");
    if (document.querySelector('[aria-rowcount], [data-virtualized]')) report("virtual-list", "Only mounted list rows are recorded. Check each required row in practice.");
    if (document.querySelector("canvas")) report("canvas-snapshot", "Canvas and WebGL internals are not reconstructed as DOM. Screenshot checkpoints preserve their visible appearance; use a separate recording for interactions inside them.");
    if (document.querySelector("video,audio")) report("media-snapshot", "Live audio and video streams are not included. Screenshots may show the current video frame.");
  }
  function listen<K extends keyof DocumentEventMap>(name: K, listener: (event: DocumentEventMap[K]) => void) {
    document.addEventListener(name, listener, true);
    listeners.push(() => document.removeEventListener(name, listener, true));
  }
  function flush(): Promise<unknown> {
    clearTimeout(flushTimer);
    flushTimer = undefined;
    if (!events.length) return sendChain;
    const batch = events.splice(0);
    const chunkId = `${sessionId}:${documentId}:${segmentId}:${String(sequence++).padStart(9, "0")}`;
    const data = { type: "events", chunkId, events: batch };
    sendChain = sendChain.then(async () => {
      let failure: unknown;
      let limitMessage: string | undefined;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const result = await send(data);
          if (result?.code === "recording-limit") {
            limitMessage = result.error;
            failure = new Error(limitMessage);
            break;
          }
          if (!result?.ok) throw new Error(result?.error || "The recording could not be saved.");
          return;
        } catch (error) { failure = error; }
      }
      if (indicator) indicator.textContent = "TourKit · Save failed — reopen recorder";
      stopObserving();
      void send({ type: "fatal", code: limitMessage ? "recording-limit" : "persistence-failed", message: limitMessage ?? "The recorder could not save the latest events. Recording stopped and previously saved steps are available in Studio." }).catch(() => {});
      throw failure;
    });
    // Preserve the rejected chain so later messages cannot skip lost events.
    void sendChain.catch(() => {});
    return sendChain;
  }
  function emit(event: BrowserCaptureEvent) {
    collectPrivateResourceKeys();
    lastEventAt = Math.max(event.timestamp, lastEventAt + EVENT_TICK_MS);
    const masked = privatizeEvent({ ...event, timestamp: lastEventAt }, location.href, (url) => {
      if (blockedResourceKeys.has(privateResourceKey(url))) return false;
      if (/^https?:/.test(url)) assets.add(url);
    }, privacyState);
    events.push(masked);
    if (events.length >= 60) void flush();
    else if (!flushTimer) flushTimer = setTimeout(() => { flushTimer = undefined; void flush(); }, 120);
  }
  function checkpoint(tag: string, payload: { stepId?: string } = {}): number {
    record.addCustomEvent(tag, payload);
    return lastEventAt;
  }
  function collectPrivateResourceKeys() {
    const selectors = `${privateSelector()},${maskedTextSelector()}`;
    const mark = (url: string) => {
      if (!url || url.startsWith("#")) return;
      try { blockedResourceKeys.add(privateResourceKey(new URL(url, location.href).href)); } catch { /* Not a resource URL. */ }
    };
    const visit = (root: Document | ShadowRoot) => {
      const privateNodes = new Set<Element>();
      for (const parent of root.querySelectorAll(selectors)) {
        if (parent === indicator) continue;
        privateNodes.add(parent);
        for (const child of parent.querySelectorAll("*")) privateNodes.add(child);
        const shadow = shadowRootFor(parent);
        if (shadow) for (const child of shadow.querySelectorAll("*")) privateNodes.add(child);
      }
      for (const node of privateNodes) {
        if (node instanceof HTMLImageElement) { mark(node.currentSrc); mark(node.src); }
        if (node instanceof HTMLVideoElement) mark(node.poster);
        const style = getComputedStyle(node);
        for (const property of ["background-image", "border-image-source", "mask-image", "list-style-image", "content", "cursor"]) rewriteCss(style.getPropertyValue(property), location.href, (url) => { mark(url); return false; });
      }
      for (const host of root.querySelectorAll("*")) if (host.shadowRoot) visit(host.shadowRoot);
    };
    visit(document);
  }
  function collectAssets(): Promise<unknown> {
    collectPrivateResourceKeys();
    const displayedImages = Array.from(document.images).filter((image) => image.complete && image.naturalWidth && /^https?:/.test(image.currentSrc)
      && !isPrivate(image) && !blockedResourceKeys.has(privateResourceKey(image.currentSrc))).map((image) => image.currentSrc);
    for (const stylesheet of document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')) if (/^https?:/.test(stylesheet.href)) assets.add(stylesheet.href);
    const urls = [...new Set([...displayedImages, ...assets])].filter((url) => !blockedResourceKeys.has(privateResourceKey(url))).slice(0, 300);
    for (const url of urls) assets.delete(url);
    const task = send({ type: "assets", urls, displayedImages: displayedImages.slice(0, 300), blockedResourceKeys: [...blockedResourceKeys].slice(0, 5000) }).catch(() => {}).finally(() => assetRequests.delete(task));
    assetRequests.add(task);
    return task;
  }
  function targetFor(element: Element) {
    const nodeId = record.mirror.getId(element);
    if (nodeId < 0) return undefined;
    const label = labelFor(element);
    return { nodeId, documentId, label, ...targetDetails(element, node => record.mirror.getId(node), document) };
  }
  function labelFor(element: Element): string {
    if (isPrivate(element)) return "Private element";
    if (element.matches("input,textarea,select,[contenteditable]")) {
      const label = (element as HTMLInputElement).labels?.[0];
      return element.getAttribute("aria-label")?.slice(0, 80) ||
        (label && !isPrivate(label) && !label.querySelector(privateTextSelector()) ? label.textContent?.trim().slice(0, 80) : "") || "field";
    }
    if (element.querySelector(privateTextSelector())) return "control";
    return (element.getAttribute("aria-label") || element.textContent || element.tagName.toLowerCase()).trim().replace(/\s+/g, " ").slice(0, 80) || "element";
  }
  function actionElement(event: Event): Element | undefined {
    const element = event.composedPath().find((item) => (item as Node).nodeType === 1) as Element | undefined;
    if (!element || indicator?.contains(element) || element === indicator || isPrivate(element)) return;
    return element.closest("button,a,input,textarea,select,[role=button],[contenteditable],label") ?? element;
  }
  function requestScreenshot(stepId: string) {
    screenshotCandidate = { stepId, revision, width: innerWidth, height: innerHeight };
    return send({ type: "screenshot", stepId, captureRevision: revision });
  }
  function scheduleResult(id: string) {
    clearTimeout(afterTimer);
    afterTimer = setTimeout(() => {
      afterTimer = undefined; clearTimeout(maxAfterTimer); maxAfterTimer = undefined;
      void checkpointResult(id).catch(() => {});
    }, 420);
    maxAfterTimer ??= setTimeout(() => {
      clearTimeout(afterTimer); afterTimer = undefined; maxAfterTimer = undefined;
      if (currentStepId) void checkpointResult(currentStepId).catch(() => {});
    }, 1800);
  }
  async function checkpointResult(id: string) {
    if (!stopRecord || preparingStop) return;
    const afterAt = checkpoint("tourkit-checkpoint");
    await flush();
    await send({ type: "step-result", stepId: id, afterAt });
    void collectAssets();
    if (settings.screenshots) void requestScreenshot(id).catch(() => {});
  }
  async function captureManualCheckpoint() {
    if (!stopRecord || preparingStop) throw new Error("Start or resume a recording on this tab first.");
    const previous = afterTimer ? currentStepId : undefined;
    clearTimeout(afterTimer); clearTimeout(maxAfterTimer); afterTimer = undefined; maxAfterTimer = undefined;
    const at = checkpoint("tourkit-manual-checkpoint");
    const id = crypto.randomUUID();
    currentStepId = id;
    lastInput = undefined;
    await flush();
    const result = await send({ type: "step", step: { id, title: "Captured checkpoint", instruction: "Review this screen, then continue.", action: "continue", at, sourceDocumentId: documentId } });
    if (!result?.ok) throw new Error("The checkpoint could not be saved.");
    if (settings.screenshots) void requestScreenshot(id).catch(() => {});
    if (previous) await send({ type: "step-result", stepId: previous, afterAt: at });
  }
  function addAction(event: Event, action: "click" | "input" | "change" | "key", key?: string) {
    if (!stopRecord || preparingStop) return;
    const element = actionElement(event);
    if (!element) return;
    if (action === "change" && lastInput?.target === element) {
      scheduleResult(lastInput.stepId); lastInput = undefined; return;
    }
    if (action === "input" && lastInput?.target === element && Date.now() - lastInput.at < 1200) {
      lastInput.at = Date.now(); scheduleResult(lastInput.stepId); return;
    }
    const id = crypto.randomUUID();
    const at = checkpoint("tourkit-before", { stepId: id });
    const target = targetFor(element);
    const candidate = screenshotCandidate;
    const screenshotGuide = action === "click" && event instanceof MouseEvent && event.detail > 0 && candidate?.revision === revision
      && candidate.width === innerWidth && candidate.height === innerHeight && event.clientX >= 0 && event.clientX <= innerWidth && event.clientY >= 0 && event.clientY <= innerHeight
      ? { frameStepId: candidate.stepId, hotspot: { x: event.clientX / candidate.width, y: event.clientY / candidate.height } }
      : undefined;
    currentStepId = id;
    if (action === "input") lastInput = { target: element, at: Date.now(), stepId: id };
    const label = labelFor(element);
    const focused = element.ownerDocument.activeElement;
    const focusNodeId = focused && !isPrivate(focused) ? record.mirror.getId(focused) : -1;
    const title = key ? "Press " + (key === " " ? "Space" : key) + " on " + label : action === "click" ? `Select ${label}` : action === "change" ? `Change ${label}` : `Complete ${label}`;
    void flush().then(() => send({ type: "step", step: {
      id, title, instruction: `${title}.`, action, at, sourceDocumentId: documentId,
      ...(target ? { target } : {}),
      ...(screenshotGuide ? { screenshotGuide } : {}),
      ...(key ? { key } : {}), ...(focusNodeId >= 0 ? { focusNodeId } : {}),
    } })).catch(() => {});
    scheduleResult(id);
  }
  function rectangles(): Rect[] {
    const result: Rect[] = [];
    const selector = `${privateSelector()},${maskedTextSelector()},${PROTECTED_INPUT_SELECTOR}${masksFormValues(settings) ? `,${FORM_VALUE_SELECTOR}` : ""}`;
    const visit = (root: Document | ShadowRoot, offsetX = 0, offsetY = 0) => {
      const cover = (element: Element, descendants = false) => {
        if (element === indicator || indicator?.contains(element)) return;
        for (const box of element.getClientRects()) if (box.width && box.height) result.push({ x: box.x + offsetX, y: box.y + offsetY, width: box.width, height: box.height });
        if (descendants) {
          for (const child of element.querySelectorAll("*")) cover(child);
          const shadow = shadowRootFor(element);
          if (shadow) for (const child of shadow.querySelectorAll("*")) cover(child);
        }
      };
      for (const element of root.querySelectorAll(selector)) {
        cover(element, !element.matches("input,textarea,select"));
      }
      for (const element of root.querySelectorAll("*")) {
        if (element.shadowRoot) visit(element.shadowRoot, offsetX, offsetY);
        else if (shadowRootFor(element)) {
          cover(element, true);
        }
        if (element instanceof HTMLIFrameElement) {
          const box = element.getBoundingClientRect();
          // Mask every embedded frame in screenshots. Pixel coordinates inside
          // transformed/zoomed frames cannot be safely inferred from DOM offsets.
          result.push({ x: box.x + offsetX, y: box.y + offsetY, width: box.width, height: box.height });
        }
      }
    };
    visit(document);
    return result;
  }
  async function prepareScreenshot(expectedDocumentId: string, expectedRevision: number): Promise<ScreenshotPreparation> {
    if (!stopRecord) throw new Error("Recording is not active.");
    if (expectedDocumentId !== documentId || expectedRevision !== revision) throw new Error("The requested checkpoint has already changed.");
    if (indicator) indicator.style.visibility = "hidden";
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    prepared = { token: crypto.randomUUID(), masks: rectangles(), width: innerWidth, height: innerHeight,
      scrollX, scrollY, revision };
    return prepared;
  }
  function validateScreenshot(token: string): boolean {
    const prior = prepared;
    const valid = Boolean(prior && prior.token === token && prior.revision === revision && prior.width === innerWidth && prior.height === innerHeight
      && prior.scrollX === scrollX && prior.scrollY === scrollY && JSON.stringify(prior.masks) === JSON.stringify(rectangles()));
    prepared = undefined;
    if (indicator) indicator.style.visibility = "visible";
    return valid;
  }
  function stopObserving() {
    clearTimeout(afterTimer); clearTimeout(maxAfterTimer); afterTimer = undefined; maxAfterTimer = undefined;
    stopRecord?.(); stopRecord = undefined;
    observer?.disconnect();
    for (const remove of listeners.splice(0)) remove();
    for (const host of blockedHosts) host.removeAttribute("data-tourkit-capture-blocked");
    blockedHosts.clear();
  }
  async function finish() {
    if (stopRecord) checkpoint("tourkit-stop");
    stopObserving();
    indicator?.remove(); indicator = undefined;
    await flush();
  }
  async function prepareStop() {
    if (!stopRecord) return;
    preparingStop = true;
    clearTimeout(afterTimer); clearTimeout(maxAfterTimer); afterTimer = undefined; maxAfterTimer = undefined;
    const afterAt = checkpoint("tourkit-final-checkpoint");
    await flush();
    if (currentStepId) {
      await send({ type: "step-result", stepId: currentStepId, afterAt });
      if (settings.screenshots) await send({ type: "screenshot", stepId: currentStepId, captureRevision: revision });
    }
    void collectAssets();
    let assetWait: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.allSettled([...assetRequests]),
      new Promise<void>((resolve) => { assetWait = setTimeout(resolve, 5000); }),
    ]);
    clearTimeout(assetWait);
  }
  async function begin() {
    if (document.readyState === "loading") {
      await new Promise<void>((resolve) => document.addEventListener("DOMContentLoaded", () => resolve(), { once: true }));
    }
    const config = await chrome.runtime.sendMessage({ channel: CHANNEL, type: "hello", viewport: { width: innerWidth, height: innerHeight, devicePixelRatio }, source: safeSource(location.href) });
    if (!config?.ok || !config.sessionId || stopRecord) return;
    sessionId = config.sessionId; documentId = config.documentId; settings = config.settings;
    sequence = 0; segmentId = crypto.randomUUID(); events = []; sendChain = Promise.resolve(); warned.clear(); preparingStop = false;
    privacyState = createCapturePrivacyState(masksFormValues(settings), (id) => {
      const node = record.mirror.getNode(id);
      return node?.nodeType === Node.ELEMENT_NODE ? node as Element : undefined;
    });
    lastInput = undefined; currentStepId = undefined; screenshotCandidate = undefined; prepared = undefined; blockedResourceKeys.clear(); assets.clear();
    indicator?.remove(); indicator = undefined;
    inspectOpaqueContent();
    indicator = document.createElement("div"); indicator.id = "tourkit-recorder-indicator";
    indicator.setAttribute("data-tourkit-capture-blocked", "");
    indicator.textContent = "TourKit · Recording";
    Object.assign(indicator.style, { position: "fixed", top: "12px", right: "12px", zIndex: "2147483647", background: "#123349", color: "white", padding: "9px 14px", font: "600 12px system-ui", borderRadius: "24px", boxShadow: "0 2px 12px #0003", pointerEvents: "none" });
    document.documentElement.append(indicator);
    observer = new MutationObserver((mutations) => {
      if (mutations.some((item) => item.target !== indicator && !indicator?.contains(item.target))) {
        revision++;
        if (currentStepId && afterTimer) scheduleResult(currentStepId);
      }
    });
    observer.observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
    emit({ type: 5, timestamp: Date.now(), data: { tag: "tourkit-document", payload: { documentId } } });
    stopRecord = record({
      emit: (event) => emit(event as BrowserCaptureEvent),
      maskAllInputs: masksFormValues(settings), maskInputOptions: { password: true },
      maskInputFn: () => "••••", maskTextFn: () => "••••",
      maskTextSelector: maskedTextSelector(), blockSelector: privateSelector(),
      slimDOMOptions: { script: true, comment: true, headMetaDescKeywords: true, headMetaSocial: true, headMetaRobots: true, headMetaHttpEquiv: true, headMetaAuthorship: true, headMetaVerification: true },
      recordCanvas: false, recordCrossOriginIframes: false, inlineStylesheet: true, collectFonts: false,
      sampling: { mousemove: false, mouseInteraction: { MouseMove: false }, scroll: 150, input: "last" },
      errorHandler(error) { report("rrweb-error", `Some page content could not be recorded: ${String(error).slice(0, 180)}`); return true; },
    });
    if (!stopRecord) {
      stopObserving();
      indicator.remove(); indicator = undefined;
      throw new Error("The initial interface snapshot could not be recorded.");
    }
    const initialId = crypto.randomUUID();
    const initialAt = checkpoint("tourkit-before", { stepId: initialId });
    listen("keydown", (event) => {
      if (event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
      const el = actionElement(event);
      if (!el || el.matches("input[type=password],input[type=file],[contenteditable],textarea")) return;
      // Native keyboard activation already produces a click or change event.
      if (el.matches("button,a,select,input") && event.key !== "Escape") return;
      if (["Enter", "Escape", "ArrowUp", "ArrowDown", "ArrowRight", "ArrowLeft", " "].includes(event.key) &&
          el.matches("[role],[tabindex],button,a,input,select")) addAction(event, "key", event.key);
    });
    listen("click", (event) => addAction(event, "click"));
    listen("beforeinput", (event) => addAction(event, "input"));
    listen("change", (event) => addAction(event, "change"));
    listen("input", () => { revision++; });
    listen("scroll", () => { revision++; });
    const resize = () => { revision++; };
    window.addEventListener("resize", resize); listeners.push(() => window.removeEventListener("resize", resize));
    const unload = () => { void flush(); };
    window.addEventListener("pagehide", unload); listeners.push(() => window.removeEventListener("pagehide", unload));
    await flush();
    currentStepId = initialId;
    await send({ type: "step", step: { id: initialId, title: config.isFirstPage ? "Start here" : "Continue on this page", instruction: "Review this screen, then continue.", action: config.isFirstPage ? "continue" : "navigate", at: initialAt, sourceDocumentId: documentId } });
    void collectAssets();
    if (settings.screenshots) void requestScreenshot(initialId).catch(() => {});
  }
  function boot(): Promise<void> {
    if (stopRecord) return Promise.resolve();
    starting ??= begin().finally(() => { starting = undefined; });
    return starting;
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message?.channel !== CHANNEL) return;
    if (message.type === "render-svg" && message.sessionId === sessionId && typeof message.dataUrl === "string" && message.dataUrl.startsWith("data:image/svg+xml;base64,")) {
      const image = new Image();
      image.src = message.dataUrl;
      void image.decode().then(() => {
        const scale = Math.min(2, 1536 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
        respond({ ok: true, dataUrl: canvas.toDataURL("image/png") });
      }).catch(() => respond({ ok: false }));
      return true;
    }
    if (message.type === "prepare-stop") { void prepareStop().then(() => respond({ ok: true })).catch((error) => respond({ ok: false, error: String(error) })); return true; }
    if (message.type === "stop-content") { void finish().then(() => respond({ ok: true })).catch((error) => respond({ ok: false, error: String(error) })); return true; }
    if (message.type === "start-content") { void boot().then(() => respond({ ok: true })).catch((error) => respond({ ok: false, error: String(error) })); return true; }
    if (message.type === "prepare-screenshot") { void prepareScreenshot(message.documentId, message.captureRevision).then((value) => respond({ ok: true, preparation: value })).catch((error) => respond({ ok: false, error: String(error) })); return true; }
    if (message.type === "validate-screenshot") { respond({ ok: true, valid: validateScreenshot(message.token) }); return; }
    if (message.type === "collect-assets") { void collectAssets(); respond({ ok: true }); }
    if (message.type === "capture-checkpoint") { void captureManualCheckpoint().then(() => respond({ ok: true })).catch((error) => respond({ ok: false, error: String(error) })); return true; }
  });
  void boot().catch(() => {});
}

installRecorder();
