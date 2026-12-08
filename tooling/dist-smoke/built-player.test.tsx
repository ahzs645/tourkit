// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
// The built package, deliberately: every other test imports source, so none of
// them can see a build that compiles and then throws in the browser.
// @ts-expect-error dist is produced by `npm run build`, and has no types here.
import { parseTutorialManifest } from "../../dist/core.js";
// @ts-expect-error dist is produced by `npm run build`, and has no types here.
import { TutorialPlayer } from "../../dist/player.js";
// @ts-expect-error dist is produced by `npm run build`, and has no types here.
import { exportTutorial } from "../../dist/export.js";

it("renders a tour from the built player", async () => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const manifest = parseTutorialManifest({
    schemaVersion: 1, id: "smoke", title: "Smoke", launch: { fixture: "app" }, interaction: "guided",
    chapters: [{ id: "tour", title: "Tour", steps: [
      { id: "one", completion: "continue", anchor: { id: "target" }, overlay: { title: "Built", body: "It runs." } },
    ] }],
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<>
    <button data-tutorial-id="target">Target</button>
    <TutorialPlayer manifest={manifest} persistProgress={false} />
  </>));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  expect(document.querySelector('[data-testid="tutorial-overlay"]')?.textContent).toContain("Built");
  await act(async () => root.unmount());
});

it("exports with Document Kit from the built package", async () => {
  const manifest = parseTutorialManifest({
    schemaVersion: 1, id: "guide", title: "Built guide", launch: { fixture: "app" },
    chapters: [{ id: "start", title: "Start", steps: [
      { id: "one", completion: "continue", overlay: { title: "Example", body: "Read this lesson." } },
    ] }],
  });
  const options = { includeScreenshots: false };
  const html = await exportTutorial({ manifest }, "html", undefined, options);
  expect(await html.blob.text()).toContain("dk-sheet");
  const pdf = await exportTutorial({ manifest }, "pdf", undefined, options);
  expect(await pdf.blob.slice(0, 5).text()).toBe("%PDF-");
});
