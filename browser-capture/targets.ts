import type { BrowserCaptureTarget } from "./types";

export const controlSelector = 'button, a, input:not([type=hidden]), select, textarea, summary, [role=button], [role=option], [role=menuitem], [role=checkbox], [role=tab], [contenteditable=true]';

export function roleOf(element: Element): string | undefined {
  const roles: Record<string, string> = { BUTTON: "button", A: "link", SELECT: "combobox", TEXTAREA: "textbox", INPUT: "textbox" };
  return element.getAttribute("role")?.slice(0, 100) || (element.matches("input[type=checkbox],input[type=radio]") ? element.getAttribute("type")! : roles[element.tagName]);
}

export function targetDetails(element: Element, getId: (node: Node) => number, root: Document) {
  const details: Partial<BrowserCaptureTarget> = {};
  const role = roleOf(element);
  if (role) details.role = role;
  for (const attr of ["data-tutorial-id", "data-tutorial", "data-testid", "id"]) {
    const value = element.getAttribute(attr);
    if (value && /^[a-zA-Z0-9_.:-]{1,100}$/.test(value)) {
      details.selector = "[" + attr + '="' + value + '"]';
      break;
    }
  }
  const box = element.getBoundingClientRect();
  const rect = { x: box.x, y: box.y, width: box.width, height: box.height };
  const path: NonNullable<BrowserCaptureTarget["path"]> = [];
  let tree = element.getRootNode();
  while (tree !== root && path.length < 32) {
    const shadow = (tree as ShadowRoot).host;
    const host = shadow || (tree as Document).defaultView?.frameElement;
    if (!host) break;
    const nodeId = getId(host);
    if (nodeId < 0) break;
    path.unshift({ kind: shadow ? "shadow" : "frame", nodeId });
    if (!shadow) {
      const bounds = host.getBoundingClientRect();
      rect.x += bounds.left + host.clientLeft;
      rect.y += bounds.top + host.clientTop;
    }
    tree = host.getRootNode();
  }
  if (path.length) details.path = path;
  if (rect.width && rect.height) details.rect = rect;
  return details;
}

type Mirror = { getNode(id: number): Node | null };
export function resolveTarget(target: BrowserCaptureTarget, doc: Document, mirror: Mirror): Element | null {
  let root: Document | ShadowRoot = doc;
  for (const item of target.path ?? []) {
    const host = mirror.getNode(item.nodeId) as Element | null;
    if (!host || host.getRootNode() !== root) return null;
    const nested = item.kind === "shadow" ? host.shadowRoot : (host as HTMLIFrameElement).contentDocument;
    if (!nested) return null;
    root = nested;
  }
  const node = mirror.getNode(target.nodeId);
  if (node?.nodeType === 1 && node.isConnected && (!target.path || node.getRootNode() === root)) return node as Element;
  // Imported selectors cannot run arbitrary CSS queries or choose among duplicates.
  const selector = target.selector;
  if (!selector && target.role && target.label) {
    const candidates = Array.from(root.querySelectorAll(controlSelector)).filter(el => roleOf(el) === target.role &&
      (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ") === target.label);
    return candidates.length === 1 ? candidates[0]! : null;
  }
  if (!selector || !/^\[(?:data-tutorial-id|data-tutorial|data-testid|id)="[A-Za-z0-9_.:-]{1,100}"\]$/.test(selector)) return null;
  const matches = root.querySelectorAll(selector);
  const match = matches.length === 1 ? matches[0] : null;
  return match && (!target.role || roleOf(match) === target.role) ? match : null;
}
