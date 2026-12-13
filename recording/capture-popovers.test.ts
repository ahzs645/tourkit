// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { restoreCapturePopovers } from "./capture-popovers";

describe("capture of open menus", () => {
  it("preserves the original and lifts only the visible non-private copy above clipping ancestors", () => {
    const live = document.implementation.createHTMLDocument();
    const copy = document.implementation.createHTMLDocument();
    live.body.innerHTML = copy.body.innerHTML =
      '<nav><div popover id="open"></div><div popover id="closed"></div></nav>' +
      '<aside data-private><div popover id="hidden"></div></aside>';
    const show = vi.fn();
    for (const menu of live.querySelectorAll<HTMLElement>("[popover]")) {
      vi.spyOn(menu, "matches").mockReturnValue(menu.id !== "closed");
      menu.getBoundingClientRect = () => new DOMRect(50, 12, 125, 60);
    }
    for (const menu of copy.querySelectorAll<HTMLElement>("[popover]")) {
      vi.spyOn(menu, "matches").mockReturnValue(false);
      menu.showPopover = show;
    }
    restoreCapturePopovers(live, copy);
    expect(show).toHaveBeenCalledOnce();
    expect(live.querySelector("nav #open")).toBeTruthy();
    expect(copy.querySelector<HTMLElement>("body > #open")?.style.left).toBe("50px");
    expect(copy.querySelector("nav #closed")).toBeTruthy();
    expect(copy.querySelector("aside #hidden")).toBeTruthy();
  });
});
