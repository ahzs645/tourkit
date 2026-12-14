// @vitest-environment happy-dom
import { act, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTutorialActionBus } from "../core/actions";
import { parseTutorialManifest } from "../core/schema";
import { TutorialPlayer } from "./tutorial-player";

// This suite controls the task/animation-frame order of the grading state
// machine. The actual overlay is covered separately by modal-integration.
vi.mock("./tutorial-overlay", () => ({
  TutorialOverlay: ({ step, status, suspended, gateAdvance, onTogglePause }: {
    suspended: boolean; step: { overlay: { title: string } }; status: string;
    gateAdvance: boolean; onTogglePause: () => void;
  }) => <>
    <div data-testid="step" data-status={status} data-paused={String(suspended)} data-gated={String(gateAdvance)}>
      {step.overlay.title}
    </div>
    <button data-testid="toggle-pause" onClick={onTogglePause}>Pause or resume</button>
  </>,
}));

let root: Root | undefined;
let container: HTMLElement;
let frames: Map<number, FrameRequestCallback>;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  frames = new Map(); let sequence = 0;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { const id = ++sequence; frames.set(id, callback); return id; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => { frames.delete(id); });
});
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; container.remove(); vi.restoreAllMocks(); });

const tasks = async () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
const frame = async () => act(async () => {
  const callbacks = [...frames.values()]; frames.clear();
  callbacks.forEach((callback) => callback(performance.now()));
});

const manifest = parseTutorialManifest({ schemaVersion: 1, id: "settling-race", title: "Project", defaultMode: "practice", launch: { fixture: "blank" },
  chapters: [{ id: "project", title: "Project", steps: [
    { id: "name", action: { id: "projects.set-name", args: { name: "Launch plan" } }, check: { all: [{ path: "name", equals: "Launch plan" }] }, overlay: { title: "Name the project", body: "Enter a name." } },
    { id: "priority", completion: "continue", overlay: { title: "Choose priority", body: "Continue the workflow." } },
  ] }],
});

async function mount(press = true) {
  const bus = createTutorialActionBus();
  const subscribeToActions = bus.subscribe.bind(bus);
  let report!: (name: string) => void;
  function Host() {
    const [state, setState] = useState({ name: "" });
    report = (name) => flushSync(() => setState({ name }));
    return <>
      <button onClick={() => {
        // Real applications may synchronously commit the UI operation before
        // publishing it to recording/Practice (as the Studio example does).
        report("Launch plan");
        bus.observe("projects.set-name", { name: "Launch plan" });
      }}>Enter name</button>
      <TutorialPlayer manifest={manifest} state={state} subscribeToActions={subscribeToActions} persistProgress={false} />
    </>;
  }
  await act(async () => root!.render(<Host />));
  await tasks();
  expect(container.querySelector('[data-testid="step"]')?.getAttribute("data-status")).toBe("waiting");
  const enterName = () => act(async () => container.querySelector("button")!.click());
  if (press) await enterName();
  return { report, enterName };
}

it("advances an earned Practice outcome when its timer runs before the matching action settles", async () => {
  await mount();
  // Run the zero-delay advance task before either settling animation frame.
  await tasks();
  await frame(); await frame(); await frame(); await tasks();
  expect(container.querySelector('[data-testid="step"]')?.textContent).toBe("Choose priority");
});

it("keeps grading when the reported outcome changes before a matching action settles", async () => {
  const { report } = await mount();
  await tasks();
  await act(async () => report("Unfinished name"));
  await frame(); await frame(); await frame(); await tasks();
  expect(container.querySelector('[data-testid="step"]')?.textContent).toBe("Name the project");
  expect(container.querySelector('[data-testid="step"]')?.getAttribute("data-status")).toBe("waiting");
});

it("rechecks an outcome undone during a pause before allowing Next or Resume to advance", async () => {
  const { report, enterName } = await mount(false);
  const pauseOrResume = () => act(async () => container.querySelector<HTMLButtonElement>('[data-testid="toggle-pause"]')!.click());
  const step = () => container.querySelector<HTMLElement>('[data-testid="step"]')!;
  await pauseOrResume();
  await enterName();
  await frame(); await frame(); await frame(); await tasks();
  expect(step().dataset.status).toBe("paused");
  expect(step().dataset.gated).toBe("false");
  await act(async () => report("Unfinished name"));
  expect(step().dataset.status).toBe("paused");
  expect(step().dataset.gated).toBe("true");
  await pauseOrResume();
  await tasks();
  expect(step().dataset.status).toBe("waiting");
  expect(step().textContent).toBe("Name the project");
  await enterName();
  await frame(); await frame(); await frame(); await tasks();
  expect(step().textContent).toBe("Choose priority");
});

it("accepts only the matching Practice command when its button and dialog disappear", async () => {
  const bus = createTutorialActionBus();
  const lesson = parseTutorialManifest({
    schemaVersion: 1, id: "dismiss-dialog", title: "Dismiss", defaultMode: "practice", launch: { fixture: "blank" },
    chapters: [{ id: "commands", title: "Commands", steps: [
      { id: "apply", anchor: { id: "commands.apply" }, action: { id: "commands.apply" },
        overlay: { title: "Apply", body: "Apply the change." } },
      { id: "review", completion: "continue", overlay: { title: "Review", body: "Review the saved change." } },
    ] }],
  });
  const button = document.createElement("button");
  button.dataset.tutorialId = "commands.apply";
  document.body.append(button);
  try {
    await act(async () => root!.render(<TutorialPlayer manifest={lesson} state={{}}
      subscribeToActions={bus.subscribe.bind(bus)} persistProgress={false} />));
    await frame(); await tasks();
    await act(async () => { bus.observe("commands.other", {}); });
    await tasks();
    expect(container.querySelector('[data-testid="step"]')?.textContent).toBe("Apply");
    await act(async () => {
      button.remove();
      bus.observe("window.closed", {});
      bus.observe("commands.apply", {});
      // Model the render delay after dismissing a large generated form.
      await new Promise(resolve => setTimeout(resolve, 100));
    });
    await frame(); await tasks();
    expect(container.querySelector('[data-testid="step"]')?.textContent).toBe("Review");
  } finally {
    button.remove();
  }
});

it.each([false, true])("requires a click on the current control for a command reported after its dialog changes (pressed %s)", async (pressed) => {
  const bus = createTutorialActionBus();
  const lesson = parseTutorialManifest({
    schemaVersion: 1, id: "dialog-transition", title: "Verify", defaultMode: "practice", launch: { fixture: "blank" },
    chapters: [{ id: "verify", title: "Verify", steps: [
      { id: "edit", anchor: { id: "account.edit" }, action: { id: "account.edit" },
        check: { all: [{ path: "saved", equals: true }] }, overlay: { title: "Edit", body: "Reopen the saved record." } },
      { id: "review", completion: "continue", overlay: { title: "Review", body: "Review the saved record." } },
    ] }],
  });
  const button = document.createElement("button");
  button.dataset.tutorialId = "account.edit";
  const other = document.createElement("button");
  document.body.append(button, other);
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  try {
    await act(async () => root!.render(<TutorialPlayer manifest={lesson} state={{ saved: true }}
      awaitsLearnerAction={() => true} subscribeToActions={bus.subscribe.bind(bus)} persistProgress={false} />));
    await frame(); await tasks();
    await act(async () => {
      (pressed ? button : other).click();
      document.body.append(dialog);
    });
    await tasks();
    expect(container.querySelector('[data-testid="step"]')?.getAttribute("data-paused")).toBe("true");
    await act(async () => {
      bus.observe("dialog.open", {});
      bus.observe("account.edit", {});
    });
    await frame(); await frame(); await frame(); await tasks();
    expect(container.querySelector('[data-testid="step"]')?.textContent).toBe(pressed ? "Review" : "Edit");
  } finally {
    await act(async () => { button.remove(); other.remove(); dialog.remove(); });
  }
});
