import type { BrowserCaptureElementEdit } from "./types";

const styleFields = {
  color: "color", backgroundColor: "background-color", borderColor: "border-color", borderRadius: "border-radius", fontSize: "font-size",
} as const;

/** Edits apply to the inert replay copy. Restore them before rrweb seeks again. */
export function applyCapturedElementEdits(edits: BrowserCaptureElementEdit[], findNode: (id: number) => Node | null): () => void {
  const undo: (() => void)[] = [];
  for (const edit of edits) {
    const node = findNode(edit.target.nodeId);
    if (node?.nodeType !== 1) continue;
    const element = node as HTMLElement | SVGElement;
    for (const field of Object.keys(styleFields) as (keyof typeof styleFields)[]) {
      const value = edit[field];
      if (value === undefined || !element.style) continue;
      const property = styleFields[field];
      const previous = element.style.getPropertyValue(property);
      const priority = element.style.getPropertyPriority(property);
      element.style.setProperty(property, typeof value === "number" ? `${value}px` : value, "important");
      undo.push(() => { if (previous) element.style.setProperty(property, previous, priority); else element.style.removeProperty(property); });
    }
    if (edit.image && element.tagName.toLowerCase() === "img") {
      const attributes = ["src", "srcset", "alt"].map((name) => [name, element.getAttribute(name)] as const);
      element.removeAttribute("srcset");
      element.setAttribute("src", edit.image.dataUrl);
      element.setAttribute("alt", edit.image.alt);
      undo.push(() => { for (const [name, value] of attributes) { if (value === null) element.removeAttribute(name); else element.setAttribute(name, value); } });
    }
    if (edit.text !== undefined) {
      const textNodes = [...element.childNodes].filter((child) => child.nodeType === 3 && child.nodeValue?.trim());
      for (const [index, child] of textNodes.entries()) {
        const previous = child.nodeValue;
        child.nodeValue = index ? "" : edit.text;
        undo.push(() => { child.nodeValue = previous; });
      }
    }
  }
  return () => { for (const restore of undo.reverse()) restore(); };
}
