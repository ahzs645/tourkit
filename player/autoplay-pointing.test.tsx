// @vitest-environment happy-dom
import { StrictMode, act, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { parseTutorialManifest } from "../core/schema";
import { TutorialPlayer } from "./tutorial-player";
import type { TutorialPlayerActionExecutor } from "./types";

// What Watch rings, and when, relative to the action it performs. How the
// ring is drawn is covered by modal-integration and the browser suites.
vi.mock("./tutorial-overlay", () => ({
  TutorialOverlay: ({ anchor, step, status, onStop }: {
    anchor: HTMLElement; step: { overlay: { title: string } }; status: string; onStop: () => void;
  }) => <div data-testid="step" data-status={status} data-ringed={anchor.dataset.tutorialId ?? anchor.tagName}>
    {step.overlay.title}<button data-testid="stop" onClick={onStop}>Stop</button>
  </div>,
}));

const manifest = parseTutorialManifest({ schemaVersion: 1, id: "point-first", title: "A question", defaultMode: "autoplay", launch: { fixture: "blank" },
  chapters: [{ id: "question", title: "Question", steps: [
    { id: "yes", anchor: { id: "question.yes" }, action: { id: "question.answer" }, overlay: { title: "Answer Yes", body: "The question closes." } },
  ] }],
});

let root: Root | undefined;
let container: HTMLElement;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; container.remove(); });

const pass = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const card = () => container.querySelector<HTMLElement>('[data-testid="step"]');

async function mount({ openAtStart, strict = false }: { openAtStart: boolean; strict?: boolean }) {
  const ringedAtAction: (string | undefined)[] = [];
  function Host() {
    const [open, setOpen] = useState(openAtStart);
    const execute: TutorialPlayerActionExecutor = async () => { ringedAtAction.push(card()?.dataset.ringed); flushSync(() => setOpen(!openAtStart)); };
    return <>
      {open && <button data-tutorial-id="question.yes">Yes</button>}
      <TutorialPlayer manifest={manifest} state={{}} onExecuteAction={execute} persistProgress={false} />
    </>;
  }
  await act(async () => root!.render(strict ? <StrictMode><Host /></StrictMode> : <Host />));
  return ringedAtAction;
}

it("rings a control before using it, then lets go of it once the action closed it", async () => {
  const ringedAtAction = await mount({ openAtStart: true });
  await pass(300);
  expect(card()?.dataset.ringed).toBe("question.yes");
  expect(ringedAtAction).toEqual([]);
  await pass(900);
  expect(ringedAtAction).toEqual(["question.yes"]);
  // Well before the full wait for a control that might come back.
  await pass(400);
  expect(card()?.dataset.ringed).toBe("BODY");
});

it("performs the action once under StrictMode", async () => {
  const ringedAtAction = await mount({ openAtStart: true, strict: true });
  await pass(1_500);
  expect(ringedAtAction).toEqual(["question.yes"]);
});

it("does not hold up a step whose control only appears with its action", async () => {
  const ringedAtAction = await mount({ openAtStart: false });
  await pass(500);
  expect(ringedAtAction).toHaveLength(1);
  expect(card()?.dataset.ringed).toBe("question.yes");
});

it("does not perform the action when stopped while pointing", async () => {
  const ringedAtAction = await mount({ openAtStart: true });
  await pass(300);
  await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="stop"]')!.click());
  await pass(1_200);
  expect(ringedAtAction).toEqual([]);
});
