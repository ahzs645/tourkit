const masked = "[data-tutorial-private], [data-private], nextjs-portal, [data-html2canvas-ignore]";

/** cloneNode loses top-layer state. The canvas painter also clips open
 * menus to their former parents, for example an Office ribbon. Restore
 * visible popovers in the copy above the page and below guide markings. */
export function restoreCapturePopovers(source: Document, clone: Document) {
  const live = source.querySelectorAll<HTMLElement>("[popover]");
  if (!live.length) return;
  const copies = clone.querySelectorAll<HTMLElement>("[popover]");
  if (live.length !== copies.length) return;
  live.forEach((menu, i) => {
    const copy = copies[i]!;
    if (typeof copy.showPopover !== "function" || menu.tagName !== copy.tagName ||
        menu.id !== copy.id || !menu.matches(":popover-open") || copy.matches(":popover-open")) return;
    // Never detach content from a private or excluded ancestor.
    if (menu.closest(masked) || copy.closest(masked)) return;
    const rect = menu.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    clone.body.append(copy);
    copy.popover = "manual";
    copy.showPopover();
    Object.assign(copy.style, {
      position: "fixed", inset: "auto", top: rect.top + "px", left: rect.left + "px",
      margin: "0", boxSizing: "border-box", width: rect.width + "px", height: rect.height + "px",
      zIndex: "2147482999",
    });
  });
}
