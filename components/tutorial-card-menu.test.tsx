// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { parseTutorialManifest } from "../core/schema";
import { tutorialLessonSummary } from "../library/model";
import { DEFAULT_TUTORIAL_STUDIO_ENVIRONMENT, TutorialStudioEnvironmentProvider } from "../studio/environment";
import { TutorialCardMenu, tutorialLaunchHref } from "./tutorial-card-menu";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const manifest = parseTutorialManifest({
  schemaVersion: 1, id: "summary-menu", title: "A summarized lesson", launch: { path: "/stage", fixture: "empty", hash: { view: "home" } },
  chapters: [{ id: "main", title: "Main", steps: [{ id: "only", completion: "continue", overlay: { title: "Only step", body: "Read the only step." } }] }],
});
const summary = tutorialLessonSummary(manifest);

afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });

it("builds launch links from a summary and loads the manifest only for actions that need its steps", async () => {
  expect(tutorialLaunchHref(summary, "autoplay")).toBe(tutorialLaunchHref(manifest, "autoplay"));
  const loadTutorial = vi.fn(async (id: string | null | undefined) => id === manifest.id ? manifest : null);
  const writeText = vi.fn(async () => undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const notices: string[] = [];
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(
      <TutorialStudioEnvironmentProvider environment={{ ...DEFAULT_TUTORIAL_STUDIO_ENVIRONMENT, loadTutorial }}>
        <TutorialCardMenu tutorial={summary} onNotice={(text) => notices.push(text)} />
      </TutorialStudioEnvironmentProvider>,
    ));
    expect(loadTutorial).not.toHaveBeenCalled();
    const button = host.querySelector<HTMLButtonElement>('[data-testid="tutorial-card-menu:summary-menu"]')!;
    await act(async () => button.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })));
    await act(async () => button.click());
    const copy = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((item) => item.textContent?.includes("Copy AI editing prompt"))!;
    await act(async () => { copy.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(loadTutorial).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Read the only step."));
    expect(notices).toEqual(["AI editing prompt for “A summarized lesson” copied."]);
  } finally { await act(async () => root.unmount()); host.remove(); }
});

it("reports a lesson that cannot be loaded instead of exporting a summary", async () => {
  const notices: string[] = [];
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(
      <TutorialStudioEnvironmentProvider environment={{ ...DEFAULT_TUTORIAL_STUDIO_ENVIRONMENT, loadTutorial: async () => null }}>
        <TutorialCardMenu tutorial={summary} onNotice={(text) => notices.push(text)} />
      </TutorialStudioEnvironmentProvider>,
    ));
    await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="tutorial-card-menu:summary-menu"]')!.click());
    const exportItem = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((item) => item.textContent?.includes("Export tutorial"))!;
    await act(async () => { exportItem.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(notices).toEqual(["“A summarized lesson” could not be loaded."]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});
