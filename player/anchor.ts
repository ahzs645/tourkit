import { DEFAULT_TUTORIAL_DOM_POLICY, SEMANTIC_APPLICATION_DIALOG_SELECTOR, type TutorialDomPolicy } from "./dom-policy";

const ANCHOR_ATTRIBUTE = "data-tutorial-id";
const ANCHOR_ALIASES_ATTRIBUTE = "data-tutorial-aliases";

function matchesAnchor(element: HTMLElement, anchorId: string): boolean {
  if (element.getAttribute(ANCHOR_ATTRIBUTE) === anchorId) return true;
  return (element.getAttribute(ANCHOR_ALIASES_ATTRIBUTE) ?? "")
    .split(/\s+/)
    .includes(anchorId);
}

/** Uses exact attribute comparison so unusual IDs never become unsafe CSS selectors. */
export function findTutorialAnchor(document: Document, anchorId: string, domPolicy: TutorialDomPolicy = DEFAULT_TUTORIAL_DOM_POLICY): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(
    `[${ANCHOR_ATTRIBUTE}], [${ANCHOR_ALIASES_ATTRIBUTE}]`,
  );
  const matches = Array.from(candidates).filter((candidate) => matchesAnchor(candidate, anchorId)
    && !candidate.closest('[hidden], [aria-hidden="true"], [inert]')
    && document.defaultView?.getComputedStyle(candidate).display !== "none"
    && document.defaultView?.getComputedStyle(candidate).visibility !== "hidden");
  const laidOut = matches.filter((candidate) => candidate.getClientRects().length > 0);
  const available = laidOut.length ? laidOut : matches; // Unit-test DOMs have no layout.
  const dialog = topmostApplicationDialog(document, { domPolicy });
  const inDialog = dialog ? available.filter((candidate) => dialog.contains(candidate)) : [];
  const scoped = inDialog.length ? inDialog : available;
  // Never silently select the first of two live controls sharing an id.
  return scoped.length === 1 ? scoped[0] : null;
}

/**
 * The list a ringed control has dropped, if it has one open: the control (or
 * a control inside the ringed element) says so the accessible way, with
 * `aria-expanded="true"` and `aria-controls` naming the list. A drop-down's
 * list is a popup of its own, drawn outside the control's box — without this
 * the ring and the spotlight stay on the closed field while the learner picks
 * from a list the overlay has dimmed.
 *
 * Only a popup counts: the control says it opens one (`aria-haspopup`, anything
 * but "false", or `role="combobox"`), or what it controls has a popup's role
 * (listbox, menu, tree, grid, dialog). A disclosure — a section heading or an
 * accordion button — carries `aria-expanded` and `aria-controls` too, but it
 * opens a panel in the page's flow, not a popup. Handing the ring to that
 * panel ringed a whole expanded section, and scrolling it into view pushed
 * the button the step points at out of its scroll port.
 */
export function openListOf(element: HTMLElement): HTMLElement | null {
  // An anchorless step's "anchor" is the page itself: searching it would pick
  // up any expanded list anywhere — a palette section behind an open modal.
  if (element === element.ownerDocument.body) return null;
  /* The element itself and everything inside it: driver.js stamps the
     element it spotlights with aria-expanded / aria-controls for a popover
     this player never opens, so an id that names nothing is skipped rather
     than taken as the answer. */
  const controls = [
    ...(element.matches('[aria-expanded="true"][aria-controls]') ? [element] : []),
    ...Array.from(element.querySelectorAll<HTMLElement>('[aria-expanded="true"][aria-controls]')),
  ];
  for (const control of controls) {
    for (const id of (control.getAttribute("aria-controls") ?? "").split(/\s+/)) {
      const list = id ? element.ownerDocument.getElementById(id) : null;
      // A list inside the element is already inside its box (the Palette's
      // always-open search results): handing the spotlight to it would only
      // shrink it and dim the rest of the region.
      if (list?.isConnected && !element.contains(list) && opensPopup(control, list)) return list;
    }
  }
  return null;
}

const POPUP_ROLES = new Set(["listbox", "menu", "tree", "grid", "dialog"]);

/**
 * Whether `control` opens `list` as a popup, rather than disclosing a panel in
 * place. An unlabelled list still counts when it is drawn over the page
 * (absolutely or fixed positioned, as a portalled drop-down is): a host whose
 * menus carry no ARIA role still drops them over the controls below, and a
 * card placed beside the closed launcher covered the items the step asks for.
 * A disclosure's panel sits in the page's flow, so it stays out.
 */
function opensPopup(control: HTMLElement, list: HTMLElement): boolean {
  const popup = control.getAttribute("aria-haspopup");
  if ((popup !== null && popup !== "false") || control.getAttribute("role") === "combobox") return true;
  if (POPUP_ROLES.has(list.getAttribute("role") ?? "")) return true;
  // A control that says it opens no popup is taken at its word.
  if (popup === "false") return false;
  const position = list.ownerDocument.defaultView?.getComputedStyle(list).position;
  return position === "absolute" || position === "fixed";
}

/**
 * What a step's ring marks: its target when it names one, else its anchor —
 * and in either case the list that control has open, while it is open.
 */
export function resolveRingElement(anchor: HTMLElement, targetId: string | null | undefined, domPolicy: TutorialDomPolicy = DEFAULT_TUTORIAL_DOM_POLICY): HTMLElement {
  const base = (targetId ? findTutorialAnchor(anchor.ownerDocument, targetId, domPolicy) : null) ?? anchor;
  return openListOf(base) ?? visibleBoxOf(base);
}

/**
 * The dialog now in front of the control this step marks, usually because the
 * step's own action opened it (Watch acts first and explains after). Like a
 * dropped list, it is what the learner is looking at. A modal counts wherever
 * it is drawn; a host's floating window only once it covers the control, since
 * such windows also stay open beside the work.
 */
export function dialogInFrontOf(anchor: HTMLElement, control: HTMLElement, domPolicy: TutorialDomPolicy = DEFAULT_TUTORIAL_DOM_POLICY): HTMLElement | null {
  const document = anchor.ownerDocument;
  // Without a control there is nothing to cover, and the dialog is ringed itself.
  if (anchor === document.body) return null;
  const front = topmostApplicationDialog(document, { domPolicy });
  if (!front || front.contains(control) || front.contains(anchor)) return null;
  if (front.matches(domPolicy.applicationDialogSelector)) return dialogPanel(front);
  const window = front.getBoundingClientRect();
  const box = control.getBoundingClientRect();
  return window.left < box.right && window.right > box.left && window.top < box.bottom && window.bottom > box.top ? front : null;
}

/** The visible window, when the element that carries the dialog role is a full-screen layer around it. */
function dialogPanel(dialog: HTMLElement): HTMLElement {
  const { clientWidth, clientHeight } = dialog.ownerDocument.documentElement;
  const fills = (element: HTMLElement) => {
    const { width, height } = element.getBoundingClientRect();
    return width >= clientWidth - 1 && height >= clientHeight - 1;
  };
  let panel = dialog;
  while (fills(panel)) {
    const inside = Array.from(panel.children).filter((child): child is HTMLElement => child instanceof HTMLElement && child.getClientRects().length > 0);
    // A backdrop fills the layer too; the window is the part that does not.
    const next = inside.find((child) => !fills(child)) ?? (inside.length === 1 ? inside[0] : undefined);
    if (!next) return dialog;
    panel = next;
  }
  return panel;
}

/**
 * The box a learner sees for `element`. A styled checkbox or radio keeps its
 * real <input> — which is what an anchor has to sit on, because replay clicks
 * the anchored element — at 0 × 0 under a painted box, and a ring around
 * nothing is no ring at all. Its label is what shows, and what a click on
 * toggles. Anything with a size of its own is returned as it is; so is
 * everything in a layout-free DOM, where every box measures 0 × 0.
 */
export function visibleBoxOf(element: HTMLElement): HTMLElement {
  const rect = element.getBoundingClientRect();
  if (rect.width >= 2 && rect.height >= 2) return element;
  const label = element instanceof HTMLInputElement ? element.labels?.[0] ?? element.closest("label") : null;
  if (!label) return element;
  const box = label.getBoundingClientRect();
  return box.width >= 2 && box.height >= 2 ? label : element;
}

export interface WaitForTutorialAnchorOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  domPolicy?: TutorialDomPolicy;
}

/**
 * MutationObserver is the primary signal, but not a complete one: it cannot
 * see into shadow roots, and some DOM environments (happy-dom among them)
 * drop mutation records under load. A slow re-resolve sweep backstops both,
 * so an anchor appearing or disappearing is never missed outright.
 */
const ANCHOR_SWEEP_MS = 500;

export function waitForTutorialAnchor(
  document: Document,
  anchorId: string,
  { timeoutMs = 5_000, signal, domPolicy = DEFAULT_TUTORIAL_DOM_POLICY }: WaitForTutorialAnchorOptions = {}
): Promise<HTMLElement> {
  const existing = findTutorialAnchor(document, anchorId, domPolicy);
  if (existing) return Promise.resolve(existing);
  if (signal?.aborted) return Promise.reject(new DOMException("Tutorial step cancelled", "AbortError"));

  return new Promise((resolve, reject) => {
    const settle = () => {
      const anchor = findTutorialAnchor(document, anchorId, domPolicy);
      if (!anchor) return;
      cleanup();
      resolve(anchor);
    };
    const observer = new MutationObserver(settle);
    const sweep = setInterval(settle, ANCHOR_SWEEP_MS);

    const cleanup = () => {
      observer.disconnect();
      clearInterval(sweep);
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException("Tutorial step cancelled", "AbortError"));
    };

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
    });
    signal?.addEventListener("abort", onAbort, { once: true });
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Could not find tutorial anchor "${anchorId}" within ${timeoutMs}ms.`));
    }, timeoutMs);
  });
}

/**
 * Watches for the element behind an anchor id being replaced.
 *
 * Ordinary React work swaps anchor nodes while a step is on screen: hovering a
 * ribbon tab upgrades its lazy tooltip wrapper, panels re-render, lists
 * virtualize. Re-resolving keeps the highlight on the live node, and reports
 * null so callers can decide how long to wait for the anchor to come back.
 */
export function observeTutorialAnchor(
  document: Document,
  anchorId: string,
  onChange: (anchor: HTMLElement | null) => void,
  domPolicy: TutorialDomPolicy = DEFAULT_TUTORIAL_DOM_POLICY,
): () => void {
  let current = findTutorialAnchor(document, anchorId, domPolicy);
  const check = () => {
    const next = findTutorialAnchor(document, anchorId, domPolicy);
    if (next === current) return;
    current = next;
    onChange(next);
  };
  const observer = new MutationObserver(check);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [ANCHOR_ATTRIBUTE, ANCHOR_ALIASES_ATTRIBUTE],
  });
  const sweep = setInterval(check, ANCHOR_SWEEP_MS);
  return () => {
    observer.disconnect();
    clearInterval(sweep);
  };
}

/** Compatibility export for the semantic selector used by both built-in policies. */
export const APPLICATION_DIALOG_SELECTOR = SEMANTIC_APPLICATION_DIALOG_SELECTOR;

type StackingPath = readonly { element: HTMLElement; level: number }[];

/** The stacking contexts an element is painted in, outermost first, ending with the element itself. */
function stackingPath(element: HTMLElement): StackingPath {
  const view = element.ownerDocument.defaultView;
  const path: { element: HTMLElement; level: number }[] = [];
  const set = (value: string | undefined) => Boolean(value) && value !== "none";
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const style = view?.getComputedStyle(node);
    const level = Number.parseInt(style?.zIndex ?? "", 10);
    if (node === element || Number.isFinite(level) || (style && (
      style.position === "fixed" || style.position === "sticky" || style.isolation === "isolate"
      || set(style.transform) || set(style.filter) || set(style.perspective)
      || (style.opacity !== "" && Number(style.opacity) < 1)
      || /paint|layout|strict|content/.test(style.contain ?? "")
    ))) path.unshift({ element: node, level: Number.isFinite(level) ? level : 0 });
  }
  return path;
}

/**
 * Which of two elements is painted in front. A z-index only ranks an element
 * within its own stacking context, so a menu at 1000 on the page is in front
 * of a window at 10000 inside an isolated stage.
 */
function compareStacking(left: StackingPath, right: StackingPath): number {
  let depth = 0;
  while (depth < left.length && depth < right.length && left[depth].element === right[depth].element) depth += 1;
  // One holds the other: the inner one is painted over it.
  if (depth === left.length || depth === right.length) return left.length - right.length;
  // Equal levels are painted in document order.
  return left[depth].level - right[depth].level
    || (left[depth].element.compareDocumentPosition(right[depth].element) & 4 /* following */ ? -1 : 1);
}

/**
 * The visible application dialog on top of the page, if one is open. Floating
 * host windows participate in anchor resolution, but only semantic dialogs
 * block the rest of the page and take precedence over the tutorial's Escape.
 */
export function topmostApplicationDialog(
  document: Document,
  { includeFloatingWindows = true, domPolicy = DEFAULT_TUTORIAL_DOM_POLICY }: { includeFloatingWindows?: boolean; domPolicy?: TutorialDomPolicy } = {},
): HTMLElement | null {
  const selector = [
    domPolicy.applicationDialogSelector,
    ...(includeFloatingWindows && domPolicy.floatingWindowSelector ? [domPolicy.floatingWindowSelector] : []),
  ].filter(Boolean).join(", ");
  if (!selector) return null;
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>(selector))
    .filter((dialog) => !dialog.closest("[data-tutorial-surface], [hidden], [aria-hidden=\"true\"], [inert]")
      && dialog.getClientRects().length > 0
      && document.defaultView?.getComputedStyle(dialog).visibility !== "hidden");
  // Host window layers can be portalled in a different DOM order from their stacking order.
  const paths = new Map(dialogs.map((dialog) => [dialog, stackingPath(dialog)]));
  dialogs.sort((left, right) => compareStacking(paths.get(left)!, paths.get(right)!));
  return dialogs.at(-1) ?? null;
}
