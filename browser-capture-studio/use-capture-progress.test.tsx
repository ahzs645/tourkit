// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CaptureRun } from "../browser-capture/results";
import type { BrowserCapturePackage, BrowserCaptureStep } from "../browser-capture/types";
import { createTutorialProgressStore } from "../player/progress";
import { captureResumeStepId, useCaptureProgress, type CaptureProgressOptions } from "./use-capture-progress";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function capture(ids: string[], edits: Record<string, Partial<BrowserCaptureStep>> = {}): BrowserCapturePackage {
  return { id: "supplier-site", title: "Supplier site", steps: ids.map((id) => ({ id, title: id, instruction: `Do ${id}.`, atMs: 0, action: "click", ...edits[id] })) } as BrowserCapturePackage;
}
const lesson = capture(["open", "name", "save", "done"]);
const progressStore = createTutorialProgressStore({ namespace: "capture-test", storage: () => localStorage });
afterEach(() => localStorage.clear());

/** Drives the hook the way the player does, without a replay. */
async function play(options: CaptureProgressOptions, source = lesson) {
  let run!: ReturnType<typeof useCaptureProgress>;
  function Player({ stepIndex, watching }: { stepIndex: number; watching: boolean }) {
    run = useCaptureProgress({ ...options, capture: source, stepIndex, watching });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  const show = (stepIndex: number, watching = false) => act(async () => root.render(<Player stepIndex={stepIndex} watching={watching} />));
  const opened = captureResumeStepId(source, options);
  await show(opened ? source.steps.findIndex((step) => step.id === opened) : 0, options.mode === "autoplay");
  return { show, opened, run: () => run, leave: () => act(async () => root.unmount()) };
}

describe("captured lesson progress", () => {
  it("reopens an interrupted run by step ID, including after the lesson is revised", async () => {
    const first = await play({ progressStore });
    await first.show(1);
    await first.show(2);
    await first.leave();
    expect(progressStore.peek("supplier-site")).toMatchObject({ stepId: "save", stepIndex: 2, mode: "practice" });
    expect(captureResumeStepId(lesson, { progressStore })).toBe("save");
    expect(captureResumeStepId(capture(["intro", "open", "name", "save"]), { progressStore })).toBe("save");
    expect(captureResumeStepId(capture(["open", "name", "done"]), { progressStore })).toBe("name");
    expect(captureResumeStepId(capture(["open", "name", "save"], { save: { disabled: true } }), { progressStore })).toBe("name");
  });

  it("clears the record at the start and on completion, and reports Practice", async () => {
    const onComplete = vi.fn();
    const player = await play({ progressStore, onComplete });
    await player.show(2);
    await player.show(0);
    expect(progressStore.peek("supplier-site")).toBeNull();
    await player.show(3);
    await act(async () => player.run().completed());
    expect(progressStore.peek("supplier-site")).toBeNull();
    expect(onComplete).toHaveBeenCalledExactlyOnceWith("practice");
    await player.leave();
  });

  it("keeps the last step that can be reopened once a typed answer is needed later", async () => {
    const branched = capture(["open", "name", "save", "done"], {
      name: { variable: "name" }, done: { bindings: [{ target: { nodeId: 1 }, template: "Hello {{name}}" }] },
    });
    const player = await play({ progressStore }, branched);
    await player.show(1);
    await player.show(2);
    await player.leave();
    expect(captureResumeStepId(branched, { progressStore })).toBe("name");
    // A record from before the answer mattered starts over instead.
    const earlier = await play({ progressStore });
    await earlier.show(3);
    await earlier.leave();
    expect(captureResumeStepId(branched, { progressStore })).toBeUndefined();
  });

  it("clears an older record when a run opened in Watch is finished by hand or reset", async () => {
    const interrupted = async () => { const run = await play({ progressStore }); await run.show(2); await run.leave(); };
    const onComplete = vi.fn();
    await interrupted();
    const byHand = await play({ progressStore, onComplete, mode: "autoplay" });
    await byHand.show(0, false);
    await byHand.show(3, false);
    await act(async () => byHand.run().completed());
    expect(onComplete).toHaveBeenLastCalledWith("practice");
    expect(progressStore.peek("supplier-site")).toBeNull();
    await byHand.leave();
    await interrupted();
    const reset = await play({ progressStore, mode: "autoplay" });
    await act(async () => reset.run().restarted());
    expect(progressStore.peek("supplier-site")).toBeNull();
    await reset.leave();
    // Watched to the end: the interrupted Practice run is still there to continue.
    await interrupted();
    const watched = await play({ progressStore, mode: "autoplay" });
    await watched.show(3, true);
    await act(async () => watched.run().completed());
    expect(progressStore.peek("supplier-site")).toMatchObject({ stepId: "save" });
    await watched.leave();
  });

  it("starts over instead of guessing a branch when the saved step is gone", async () => {
    const steps = ["open", "a1", "a2", "b1", "b2"];
    const links = { open: { links: [{ target: { nodeId: 1 }, stepId: "b1" }] }, a2: { finishOnSuccess: true } } as Record<string, Partial<BrowserCaptureStep>>;
    const player = await play({ progressStore }, capture(steps, links));
    await player.show(3);
    await player.leave();
    expect(captureResumeStepId(capture(steps, links), { progressStore })).toBe("b1");
    const without = { ...links, open: { links: [{ target: { nodeId: 1 }, stepId: "b2" }] } } as Record<string, Partial<BrowserCaptureStep>>;
    expect(captureResumeStepId(capture(["open", "a1", "a2", "b2"], without), { progressStore })).toBeUndefined();
    expect(captureResumeStepId(capture(steps, { ...without, b1: { disabled: true } }), { progressStore })).toBeUndefined();
  });

  it("does not credit or save steps that Watch performed, until the learner starts again", async () => {
    const onComplete = vi.fn();
    const player = await play({ progressStore, onComplete });
    await player.show(1);
    await player.show(2, true);
    await player.show(3);
    expect(progressStore.peek("supplier-site")).toMatchObject({ stepId: "name" });
    await act(async () => player.run().completed());
    expect(onComplete).toHaveBeenLastCalledWith("autoplay");
    expect(progressStore.peek("supplier-site")).toBeNull();
    await act(async () => player.run().restarted());
    await player.show(0);
    await player.show(3);
    await act(async () => player.run().completed());
    expect(onComplete).toHaveBeenLastCalledWith("practice");
    await player.leave();
  });

  it("opens Watch at the start and leaves an interrupted Practice run alone", async () => {
    const practice = await play({ progressStore });
    await practice.show(2);
    await practice.leave();
    const watch = await play({ progressStore, mode: "autoplay" });
    expect(watch.opened).toBeUndefined();
    await watch.show(3, true);
    await act(async () => watch.run().completed());
    expect(captureResumeStepId(lesson, { progressStore })).toBe("save");
    await watch.leave();
  });

  it("stores nothing without a store and reports each step shown", async () => {
    const onStepChange = vi.fn();
    const player = await play({ onStepChange }, capture(["open", "name", "save"], { name: { disabled: true } }));
    await player.show(2);
    await act(async () => player.run().completed());
    expect(onStepChange.mock.calls).toEqual([
      [{ id: "open", title: "open", instructions: "Do open.", completion: "outcome" }, 0],
      [{ id: "save", title: "save", instructions: "Do save.", completion: "outcome" }, 1],
    ]);
    expect(localStorage.length).toBe(0);
    await player.leave();
  });

  it("never writes a run into a store supplied after it began", async () => {
    const other = createTutorialProgressStore({ namespace: "someone-else", storage: () => localStorage });
    const options: CaptureProgressOptions = { progressStore };
    const player = await play(options);
    options.progressStore = other;
    await player.show(2);
    expect(other.peek("supplier-site")).toBeNull();
    expect(progressStore.peek("supplier-site")).toMatchObject({ stepId: "save" });
    await player.leave();
  });

  describe("results", () => {
    const report = () => { const runs: CaptureRun[] = []; return { runs, onRun: (run: CaptureRun) => { runs.push(run); } }; };

    it("reports each move and the finished run, once per learner's go", async () => {
      const { runs, onRun } = report();
      const player = await play({ onRun });
      player.run().moved({ step: "open", to: "name" });
      await player.show(1);
      player.run().moved({ step: "name", right: false });
      player.run().moved({ step: "name", to: null });
      await act(async () => player.run().completed());
      expect(runs.map(({ at, finished, moves }) => [at, finished, moves.length])).toEqual([["name", false, 1], ["name", false, 2], ["name", true, 3]]);
      expect(new Set(runs.map(({ id }) => id)).size).toBe(1);
      expect(player.run().results()).toEqual(runs.at(-1));
      player.run().restarted();
      player.run().moved({ step: "open", to: "name" });
      expect(runs.at(-1)).toMatchObject({ at: "name", finished: false, moves: [{ step: "open" }] });
      expect(runs.at(-1)!.id).not.toBe(runs[0]!.id);
      await player.leave();
    });

    it("goes on with an interrupted run, and leaves out one whose start is unknown", async () => {
      const first = report(), second = report(), third = report();
      const before = await play({ progressStore, onRun: first.onRun });
      before.run().moved({ step: "open", to: "name" });
      await before.show(1);
      before.run().moved({ step: "name", to: "save" });
      await before.show(2);
      await before.leave();
      const after = await play({ progressStore, onRun: second.onRun });
      expect(after.opened).toBe("save");
      after.run().moved({ step: "save", to: "done" });
      expect(second.runs[0]).toMatchObject({ id: first.runs[0]!.id, moves: [{ step: "open" }, { step: "name" }, { step: "save" }] });
      await after.leave();
      // Saved by a player that kept no results.
      const quiet = await play({ progressStore });
      await quiet.show(3);
      await quiet.leave();
      const late = await play({ progressStore, onRun: third.onRun });
      late.run().moved({ step: "done", to: null });
      await act(async () => late.run().completed());
      expect(third.runs).toEqual([]);
      await late.leave();
    });

    it("marks a run that Watch moved and says nothing more about it", async () => {
      const { runs, onRun } = report();
      const player = await play({ onRun });
      await player.show(1, true);
      player.run().moved({ step: "name", to: null });
      await act(async () => player.run().completed());
      expect(runs).toEqual([expect.objectContaining({ watched: true, finished: false })]);
      expect(player.run().results()).toBeUndefined();
      await player.leave();
    });
  });
});
