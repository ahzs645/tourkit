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
  TutorialOverlay: ({ anchor, step, status, suspensionReason, onStop }: {
    anchor: HTMLElement; step: { overlay: { title: string } }; status: string; suspensionReason: string | null; onStop: () => void;
  }) => <div data-testid="step" data-status={status} data-suspended={suspensionReason ?? ""} data-ringed={anchor.dataset.tutorialId ?? anchor.tagName}>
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

it("goes on when using the control scrolls it out of view", async () => {
  // The button opens a panel further down, and the page scrolls to it.
  let top = 20;
  const original = HTMLElement.prototype.getBoundingClientRect;
  const rects = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.dataset.tutorialId !== "question.yes") return original.call(this);
    return { x: 20, y: top, left: 20, top, right: 120, bottom: top + 30, width: 100, height: 30, toJSON: () => ({}) } as DOMRect;
  });
  const scroll = async (to: number) => { top = to; await act(async () => { document.dispatchEvent(new Event("scroll")); }); await pass(50); };
  try {
    const performed = vi.fn(async () => undefined);
    await act(async () => root!.render(<>
      <button data-tutorial-id="question.yes">Yes</button>
      <TutorialPlayer manifest={manifest} state={{}} onExecuteAction={performed} persistProgress={false} />
    </>));
    await pass(300);
    expect(performed).not.toHaveBeenCalled();
    await scroll(-400);
    expect(card()?.dataset.suspended).toBe("anchor-out-of-view");
    await scroll(20);
    expect(card()?.dataset.suspended).toBe("");
    await vi.waitFor(() => expect(performed).toHaveBeenCalledTimes(1), { timeout: 3_000 });
    await scroll(-400);
    expect(card()?.dataset.suspended).toBe("");
  } finally { rects.mockRestore(); }
});
