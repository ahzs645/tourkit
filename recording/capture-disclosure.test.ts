// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { hideCollapsedCaptureContent } from "./capture-interface";

it("keeps expanded tree rows and removes collapsed descendants only from the capture", () => {
  const live = document.implementation.createHTMLDocument();
  const clone = document.implementation.createHTMLDocument();
  live.body.innerHTML = clone.body.innerHTML =
    "<details open><summary>Workspace</summary><details><summary>Folders</summary>" +
    "Hidden text<ul><li>Hidden folder</li></ul></details><div>Reports</div></details>";
  hideCollapsedCaptureContent(clone);
  expect(clone.body.textContent).toBe("WorkspaceFoldersReports");
  expect(live.body.textContent).toContain("Hidden folder");
});
