// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { parseTutorialManifest } from "../core/schema";
import { createTutorialCompletionStore } from "./completion-store";
import { TutorialPlayer } from "./tutorial-player";

// Reproduction of two progress defects:
// 1. Saved progress was a step number, so a later lesson revision that
//    inserted, removed or reordered steps resumed the learner on another step.
// 2. A completion record held one mode, so finishing a lesson in Watch after
//    Practice replaced the Practice completion.

const step = (id: string, title: string) => ({ id, completion: "continue" as const, overlay: { title, body: `${title}.` } });
const lesson = (steps: ReturnType<typeof step>[]) => parseTutorialManifest({
  schemaVersion: 1, id: "revised-lesson", title: "A revised lesson", launch: { fixture: "empty" },
  chapters: [{ id: "main", title: "Main", steps }],
});
const firstRevision = lesson([step("intro", "Welcome"), step("open", "Open the form"), step("fill", "Fill in the form"), step("save", "Save the form")]);

let root: Root | undefined;
let container: HTMLElement;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  sessionStorage.clear(); localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  container.remove();
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
const title = () => document.querySelector('[data-testid="tutorial-overlay"] h2')?.textContent;
const next = () => [...document.querySelectorAll<HTMLButtonElement>('[data-testid="tutorial-overlay"] button')]
  .find((candidate) => candidate.textContent?.trim() === "Next");
const prompt = () => document.querySelector('[data-testid="tutorial-resume-prompt"]');

async function interruptAt(stepTitle: string) {
  await act(async () => root!.render(<TutorialPlayer manifest={firstRevision} state={{}} mode="practice" />));
  await flush();
  while (title() !== stepTitle) {
    await act(async () => next()!.click());
    await flush();
  }
  // A reload: the run ends without Stop or Finish, so its progress stays.
  await act(async () => root!.unmount());
  root = createRoot(container);
}

async function resume(manifest: typeof firstRevision) {
  await act(async () => root!.render(<TutorialPlayer manifest={manifest} state={{}} mode="practice" />));
  await flush();
  const continueButton = document.querySelector<HTMLButtonElement>('[data-testid="tutorial-resume-continue"]');
  if (!continueButton) return null;
  await act(async () => continueButton.click());
  await flush();
  return title();
}

it("resumes on the same step after a later revision inserts a step before it", async () => {
  await interruptAt("Fill in the form");
  const inserted = lesson([step("intro", "Welcome"), step("account", "Choose an account"), step("open", "Open the form"), step("fill", "Fill in the form"), step("save", "Save the form")]);
  expect(await resume(inserted)).toBe("Fill in the form");
});

it("resumes on the same step after a later revision reorders the lesson", async () => {
  await interruptAt("Fill in the form");
  const reordered = lesson([step("intro", "Welcome"), step("fill", "Fill in the form"), step("open", "Open the form"), step("save", "Save the form")]);
  expect(await resume(reordered)).toBe("Fill in the form");
});

it("never resumes on another step when a revision removes the saved step", async () => {
  await interruptAt("Fill in the form");
  const removed = lesson([step("intro", "Welcome"), step("open", "Open the form"), step("save", "Save the form"), step("share", "Share the form")]);
  // The nearest earlier step that still exists is "Open the form".
  expect(await resume(removed)).toBe("Open the form");
  expect(prompt()).toBeNull();
});

it("keeps a Practice completion when the lesson is later finished in Watch", () => {
  const completions = createTutorialCompletionStore();
  completions.mark("revised-lesson", "practice");
  completions.mark("revised-lesson", "autoplay");
  const record = completions.read()["revised-lesson"];
  expect(record.mode).toBe("practice");
  expect(Object.keys(record.modes ?? {}).sort()).toEqual(["autoplay", "practice"]);
});
