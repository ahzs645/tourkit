import { record } from "@rrweb/record";
import { privatizeEvent } from "../../apps/recorder-extension/privacy";
import { PRIVATE_SELECTOR, MASKED_TEXT_SELECTOR } from "../../apps/recorder-extension/protocol";
import type { BrowserCaptureEvent } from "../../browser-capture/types";

// Each checkpoint is a full document. The player can seek directly to any step,
// including across server-rendered wp-admin navigations.
export function checkpoint(target?: Element) {
  const resources = new Set<string>();
  const events: BrowserCaptureEvent[] = [];
  const stop = record({
    emit(event) {
      if (event.type === 2 || event.type === 4) events.push(privatizeEvent(event as BrowserCaptureEvent, location.href, (url) => {
        if (url.startsWith(location.origin + "/")) resources.add(url);
      }));
    },
    maskAllInputs: true, maskTextSelector: MASKED_TEXT_SELECTOR,
    blockSelector: PRIVATE_SELECTOR + ",iframe,input[type=hidden]",
    inlineStylesheet: true, slimDOMOptions: "all", recordCanvas: false,
  });
  try {
    const nodeId = target ? record.mirror.getId(target) : -1;
    if (!events.some(event => event.type === 2) || (target && nodeId < 0))
      throw new Error("The requested target or document could not be recorded.");
    // Submit controls display their value as their button caption. The recorder
    // masks values, so recover only visible button captions in the demo site.
    const captions = new Map(Array.from(document.querySelectorAll<HTMLInputElement>("input[type=submit],input[type=button]"))
      .filter(button => !button.closest(PRIVATE_SELECTOR + "," + MASKED_TEXT_SELECTOR))
      .map(button => [record.mirror.getId(button), button.value]));
    const hidden = new Set(Array.from(document.querySelectorAll("input[type=hidden]"), input => record.mirror.getId(input)));
    type CapturedElement = {
      id: number;
      tagName?: string;
      attributes: Record<string, string>;
      childNodes?: CapturedElement[];
    };
    function restoreCaption(node: CapturedElement) {
      if (hidden.has(node.id) && node.tagName === "input") node.attributes = { type: "hidden" };
      const caption = captions.get(node.id);
      if (caption !== undefined && node.tagName === "input") node.attributes.value = caption;
      node.childNodes?.forEach(restoreCaption);
    }
    for (const event of events) if (event.type === 2) restoreCaption((event.data as { node: CapturedElement }).node);
    return { events, nodeId, resources: [...resources], path: location.pathname };
  } finally {
    stop?.();
  }
}
