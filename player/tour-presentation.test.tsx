// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseTutorialManifest } from "../core/schema";
import { tutorialManifestToRecordingDraft, tutorialRecordingDraftToManifest } from "../recording/draft";
import { TutorialPlayer } from "./tutorial-player";
import type { TutorialCardRenderProps, TutorialPlayerActionExecutor, TutorialPlayerProps } from "./types";

// A product tour: reading steps over a host whose second control lives in a
// drawer that only the host's own navigation opens.
const tour = parseTutorialManifest({
  schemaVersion: 1, id: "product-tour", title: "Product tour", launch: { fixture: "app" },
  interaction: "guided", card: { size: "compact" },
  chapters: [{ id: "tour", title: "Tour", steps: [
    { id: "intro", completion: "continue", anchor: { id: "app.toolbar", placement: "bottom", align: "start" },
      overlay: { title: "The toolbar", body: "Everything starts here." } },
    { id: "drawer", completion: "continue", anchor: { id: "drawer.item" },
      prepare: [{ id: "drawer.open", args: { panel: "files" } }],
      overlay: { title: "Your files", body: "The drawer lists them." } },
  ] }],
});

let root: Root | undefined;
let container: HTMLElement;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  container.remove();
  vi.restoreAllMocks();
});

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
const title = () => document.querySelector('[data-testid="tutorial-overlay"] h2')?.textContent;
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('[data-testid="tutorial-overlay"] button')]
  .find((candidate) => candidate.textContent?.trim() === name);

async function mount(props: Partial<TutorialPlayerProps> = {}) {
  const executed: { id: string; args?: unknown }[] = [];
  function Host() {
    const [drawerOpen, setDrawerOpen] = useState(false);
    const execute: TutorialPlayerActionExecutor = (action) => {
      executed.push({ id: action.id, args: action.args });
      if (action.id === "drawer.open") setDrawerOpen(true);
    };
    return <>
      <div data-tutorial-id="app.toolbar">Toolbar <input aria-label="Search" /></div>
      {drawerOpen ? <aside><button data-tutorial-id="drawer.item">report.pdf</button></aside> : null}
      <TutorialPlayer manifest={tour} state={{ drawerOpen }} onExecuteAction={execute} persistProgress={false} {...props} />
    </>;
  }
  await act(async () => root!.render(<Host />));
  await flush();
  return { executed };
}

it("runs a step's prepare actions before locating its anchor, and again on every entry", async () => {
  const { executed } = await mount();
  expect(title()).toBe("The toolbar");
  expect(executed).toEqual([]);

  await act(async () => button("Next")!.click());
  await flush();
  expect(title()).toBe("Your files");
  expect(executed).toEqual([{ id: "drawer.open", args: { panel: "files" } }]);

  await act(async () => button("Back")!.click());
  await flush();
  await act(async () => button("Next")!.click());
  await flush();
  expect(title()).toBe("Your files");
  expect(executed).toHaveLength(2);
});

it("localises the card and offers a Skip button that stops the run", async () => {
  const onStop = vi.fn();
  await mount({
    onStop,
    labels: { practice: "", progress: "{current}/{total}", next: "Weiter", previous: "Zurück", skip: "Überspringen", stop: "Tour schließen" },
    appearance: { showSkip: true, ring: false, overlayOpacity: 0.7, closeIcon: "close" },
  });
  expect(document.querySelector('[data-testid="tutorial-card-heading"]')?.textContent).toBe("1/2");
  expect(button("Weiter")?.getAttribute("aria-label")).toBe("Weiter");
  expect(document.querySelector('[aria-label="Tour schließen"] svg.lucide-x')).not.toBeNull();
  expect(document.querySelector('[data-testid="tutorial-spotlight"]')).toBeNull();

  await act(async () => document.querySelector<HTMLButtonElement>('[data-testid="tutorial-skip"]')!.click());
  await flush();
  expect(onStop).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[data-testid="tutorial-overlay"]')).toBeNull();
});

it("moves with the arrow keys when asked, but never out of an editable field", async () => {
  await mount({ keyboardNavigation: true });
  const press = (key: string, target: EventTarget = document.body) =>
    act(async () => { target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });

  await press("ArrowRight", container.querySelector("input")!);
  await flush();
  expect(title()).toBe("The toolbar");

  await press("ArrowRight");
  await flush();
  expect(title()).toBe("Your files");

  await press("ArrowLeft");
  await flush();
  expect(title()).toBe("The toolbar");
});

it("ignores the arrow keys unless keyboard navigation is on", async () => {
  await mount();
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  await flush();
  expect(title()).toBe("The toolbar");
});

it("lets the host draw the card while Tourkit keeps navigation and recovery", async () => {
  const onComplete = vi.fn();
  await mount({
    onComplete,
    keyboardNavigation: true,
    renderCard: (card) => (
      <div className="host-popover">
        <strong>{card.title}</strong>
        <p>{card.body}</p>
        {card.notice}
        <footer>
          <span data-testid="host-progress">{card.progress}</span>
          <button type="button" disabled={!card.canGoPrevious} onClick={card.previous}>Prev</button>
          <button type="button" disabled={!card.canGoNext} onClick={card.next}>{card.isFinish ? "Done" : "Next"}</button>
        </footer>
      </div>
    ),
  });
  const card = document.querySelector<HTMLElement>('[data-testid="tutorial-overlay"] section')!;
  expect(card.dataset.customCard).toBe("true");
  expect(card.querySelector(".host-popover strong")?.textContent).toBe("The toolbar");
  expect(document.querySelector('[data-testid="host-progress"]')?.textContent).toBe("1 of 2");
  expect(button("Prev")?.disabled).toBe(true);
  expect(document.querySelector('[data-testid="tutorial-card-heading"]')).toBeNull();
  // Tourkit's own card chrome is gone, but its styles stay off the host's card.
  expect(card.style.background).toBe("");

  await act(async () => button("Next")!.click());
  await flush();
  expect(card.querySelector(".host-popover strong")?.textContent).toBe("Your files");
  expect(button("Prev")?.disabled).toBe(false);

  await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })));
  await flush();
  expect(onComplete).toHaveBeenCalledTimes(1);
});

it("notices a control that slid into view on a transform once its transition ends", async () => {
  // The toolbar starts off screen, as a drawer's contents do mid-slide.
  let left = -400;
  const original = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.dataset.tutorialId !== "app.toolbar") return original.call(this);
    return { x: left, y: 20, left, top: 20, right: left + 200, bottom: 60, width: 200, height: 40, toJSON: () => ({}) } as DOMRect;
  });
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(() => [{}] as unknown as DOMRectList);
  await mount();
  const overlay = () => document.querySelector<HTMLElement>('[data-testid="tutorial-overlay"]');
  expect(overlay()?.dataset.suspensionReason).toBe("anchor-out-of-view");

  left = 20;
  await act(async () => {
    container.querySelector('[data-tutorial-id="app.toolbar"]')!.dispatchEvent(new Event("transitionend", { bubbles: true }));
  });
  await flush();
  expect(overlay()?.dataset.suspensionReason).toBe("");
});

it("does not count focus on the card as leaving the application", async () => {
  // A host menu closes when focus goes to something outside it.
  const left = vi.fn();
  document.addEventListener("focusin", left);
  try {
    await mount();
    await act(async () => button("Next")!.focus());
    expect(document.activeElement).toBe(button("Next"));
    await act(async () => button("Next")!.click());
    await flush();
    expect(title()).toBe("Your files");
    expect(left).not.toHaveBeenCalled();
    await act(async () => container.querySelector<HTMLElement>("aside button")!.focus());
    expect(left).toHaveBeenCalled();
  } finally { document.removeEventListener("focusin", left); }
});

const pressRight = (repeat = false) => act(async () => {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, repeat }));
});

it("moves one step per press, so a held arrow key cannot read past the tour", async () => {
  await mount({ keyboardNavigation: true });
  await pressRight(true);
  await flush();
  expect(title()).toBe("The toolbar");
  await pressRight();
  await flush();
  expect(title()).toBe("Your files");
});

it("leaves pointer-events alone on the host's own elements", async () => {
  await mount();
  const css = document.querySelector('[data-testid="tutorial-overlay"] style')?.textContent ?? "";
  expect(css).toContain(".driver-overlay");
  expect(css).not.toMatch(/\.driver-active \* *\{/);
});

describe("a step that cannot be shown", () => {
  const broken = parseTutorialManifest({
    schemaVersion: 1, id: "broken-tour", title: "Broken tour", launch: { fixture: "app" },
    interaction: "guided",
    chapters: [{ id: "tour", title: "Tour", steps: [
      { id: "fine", completion: "continue", anchor: { id: "app.toolbar" }, overlay: { title: "Fine", body: "It works." } },
      { id: "missing", completion: "continue", anchor: { id: "never.there", waitMs: 20 }, overlay: { title: "Gone", body: "No control." } },
      { id: "after", completion: "continue", anchor: { id: "app.toolbar" }, overlay: { title: "After", body: "Past it." } },
    ] }],
  });
  const fail = async (props: Partial<TutorialPlayerProps>) => {
    await mount({ manifest: broken, keyboardNavigation: true, ...props });
    await pressRight();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 120)); });
  };

  it("tells the host once, naming the step and the kind of failure", async () => {
    const onError = vi.fn();
    await fail({ onError });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toMatchObject({ kind: "anchor", stepIndex: 1, step: { id: "missing" } });
    expect(onError.mock.calls[0][0].message).toContain("never.there");
  });

  it("hands the recovery to the host's card, in the host's words", async () => {
    const card = vi.fn((props: TutorialCardRenderProps) => <div data-testid="host-card">
      <p>{props.error?.help ?? props.body}</p>
      {props.error ? <button onClick={props.error.recover}>{props.error.recoverLabel}</button> : null}
      <button onClick={props.next}>{props.isFinish ? "Done" : "Onward"}</button>
    </div>);
    await fail({ renderCard: card, labels: { errorAnchorHelp: "That control is not here.", retry: "Again", next: "Next" } });

    const host = document.querySelector('[data-testid="tutorial-error"]')!;
    expect(host.textContent).toContain("That control is not here.");
    expect(host.textContent).toContain("Again");
    expect(host.textContent).not.toContain("never.there");
    expect(document.activeElement).toBe(host);
    expect(card.mock.lastCall![0].error?.kind).toBe("anchor");

    await act(async () => [...host.querySelectorAll("button")].find((item) => item.textContent === "Onward")!.click());
    await flush();
    expect(card.mock.lastCall![0].step.id).toBe("after");
    expect(card.mock.lastCall![0].error).toBeNull();
  });

  it("stops on Escape from the error card, with or without a host card", async () => {
    for (const renderCard of [undefined, () => <p>Host card</p>]) {
      const onStop = vi.fn();
      await fail({ onStop, renderCard });
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      expect(onStop).toHaveBeenCalledTimes(1);
      await act(async () => root!.render(null));
    }
  });
});

it("keeps prepare actions and card alignment through a Studio draft", () => {
  const draft = tutorialManifestToRecordingDraft(tour, new Date("2026-01-01T00:00:00.000Z"));
  expect(draft.steps[0].anchorAlign).toBe("start");
  expect(draft.steps[1].prepare).toEqual([{ id: "drawer.open", args: { panel: "files" }, match: "subset" }]);
  const roundTrip = tutorialRecordingDraftToManifest(draft);
  expect(roundTrip.chapters[0].steps[0].anchor).toMatchObject({ placement: "bottom", align: "start" });
  expect(roundTrip.chapters[0].steps[1].prepare).toEqual(tour.chapters[0].steps[1].prepare);
  expect(roundTrip.card.size).toBe("compact");
});
