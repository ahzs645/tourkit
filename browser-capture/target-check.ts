import { controlSelector, roleOf } from "./targets";
import type { BrowserCaptureTarget } from "./types";

export interface TargetCheck {
  /** `changed`: a learner would still find a control here, but not quite the recorded one. */
  status: "found" | "changed" | "missing";
  detail?: string;
  /** The name the control has now. */
  label?: string;
  element?: Element;
}

const tidy = (text: string | null | undefined) => (text ?? "").trim().replace(/\s+/g, " ").slice(0, 500);

/** The names Studio and the browser recorder may give a control, best first. */
function namesOf(element: Element): string[] {
  const labelled = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean).map(id => element.ownerDocument.getElementById(id)?.textContent ?? "").join(" ");
  const labels = "labels" in element ? Array.from((element as HTMLInputElement).labels ?? [], label => label.textContent ?? "") : [];
  return [element.getAttribute("aria-label"), labelled, labels.join(" "), labels[0], element.getAttribute("title"), element.textContent, element.tagName.toLowerCase()].map(tidy).filter(Boolean);
}

/** The recorder cuts names at this length. */
const CUT = 80;

function sameName(name: string, label: string, typed: readonly string[]): boolean {
  if (name === label || (label.length >= CUT - 1 && name.startsWith(label))) return true;
  // "Open Spring launch" is still the control for a project the check called something else.
  return typed.some(value => {
    const at = value ? name.indexOf(value) : -1;
    if (at < 0) return false;
    const [before, after] = [name.slice(0, at), name.slice(at + value.length)];
    return before.length + after.length > 2 && label.length > before.length + after.length && label.startsWith(before) && label.endsWith(after);
  });
}

function visible(element: Element): boolean {
  return element.getClientRects().length > 0 && element.ownerDocument.defaultView?.getComputedStyle(element).visibility !== "hidden";
}

/** Look for a recorded control on the live page. Nothing is clicked or changed. `typed` is what was entered on the way here. */
export function checkTarget(target: BrowserCaptureTarget, doc: Document, typed: readonly string[] = []): TargetCheck {
  const roots: (Document | ShadowRoot)[] = [doc];
  for (const root of roots) for (const element of root.querySelectorAll("*")) if (element.shadowRoot) roots.push(element.shadowRoot);
  // "field" is the recorder's word for a control whose name it kept private.
  const label = target.label === "field" ? "" : tidy(target.label);
  const isNamed = (element: Element) => namesOf(element).some(name => sameName(name, label, typed));
  let selected: Element[] = [];
  if (target.selector) {
    try { selected = roots.flatMap(root => [...root.querySelectorAll(target.selector!)]).filter(visible); }
    catch { /* A selector the browser cannot read finds nothing. */ }
  }
  const named = label ? roots.flatMap(root => [...root.querySelectorAll(controlSelector)]).filter(element => visible(element) && (!target.role || roleOf(element) === target.role) && isNamed(element)) : [];
  const result = (status: TargetCheck["status"], element: Element, detail?: string): TargetCheck => ({ status, element, label: namesOf(element)[0]!, ...(detail ? { detail } : {}) });

  const both = selected.find(element => !label || isNamed(element));
  if (both) return selected.length === 1 || label ? result("found", both) : result("changed", both, `${selected.length} elements match its selector.`);
  if (selected.length) return result("changed", selected[0]!, `It is now called “${namesOf(selected[0]!)[0]}”, not “${label}”.`);
  if (named.length > 1) return result("changed", named[0]!, `${named.length} controls are called “${label}”.`);
  if (named.length) return target.selector ? result("changed", named[0]!, "It was found by its name. Its recorded selector no longer matches.") : result("found", named[0]!);
  return { status: "missing", detail: `No visible control matches ${label ? `“${label}”` : target.selector ?? "the recorded element"}.` };
}
