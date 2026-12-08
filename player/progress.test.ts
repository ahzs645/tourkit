// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from "vitest";

import { deriveTutorialLessonRevision, tutorialLessonRevision } from "../core/lesson-revision";
import { createTutorialCompletionStore, tutorialCompletedModes } from "./completion-store";
import {
  clearTutorialProgress,
  createTutorialProgressStore,
  peekTutorialProgress,
  readTutorialProgress,
  saveTutorialProgress,
  tutorialProgressPosition,
  type TutorialProgressLesson,
} from "./progress";

const lessonOf = (...ids: string[]): TutorialProgressLesson & { revision?: string } =>
  ({ chapters: [{ id: "main", title: "Main", steps: ids.map((id) => ({ id })) }] }) as unknown as TutorialProgressLesson;
const original = lessonOf("intro", "open", "fill", "save", "share");
const saveAt = (lesson: TutorialProgressLesson, stepIndex: number, extra: Record<string, unknown> = {}) =>
  saveTutorialProgress("demo", { ...tutorialProgressPosition(lesson, stepIndex), mode: "practice", aliases: {}, savedAt: Date.now(), ...extra });

describe("lesson revisions", () => {
  it("derives a stable revision from the ordered step IDs only", () => {
    expect(tutorialLessonRevision(original)).toBe(tutorialLessonRevision(lessonOf("intro", "open", "fill", "save", "share")));
    expect(tutorialLessonRevision(original)).toBe(deriveTutorialLessonRevision(["intro", "open", "fill", "save", "share"]));
    expect(tutorialLessonRevision(original)).toMatch(/^steps-5-/);
    expect(tutorialLessonRevision(lessonOf("intro", "fill", "open", "save", "share"))).not.toBe(tutorialLessonRevision(original));
    expect(tutorialLessonRevision(lessonOf("intro", "open", "fill", "save"))).not.toBe(tutorialLessonRevision(original));
    // Chapter boundaries do not change which step a position names.
    const split = { chapters: [{ id: "a", steps: [{ id: "intro" }, { id: "open" }] }, { id: "b", steps: [{ id: "fill" }, { id: "save" }, { id: "share" }] }] } as unknown as TutorialProgressLesson;
    expect(tutorialLessonRevision(split)).toBe(tutorialLessonRevision(original));
  });

  it("prefers an authored revision", () => {
    expect(tutorialLessonRevision({ ...original, revision: "2026-12" })).toBe("2026-12");
  });
});

describe("tutorial progress persistence", () => {
  afterEach(() => sessionStorage.clear());

  it("saves the step ID, lesson revision and earlier steps rather than a bare number", () => {
    saveAt(original, 2, { aliases: { textField: { id: "field-1" } } });
    const stored = JSON.parse(sessionStorage.getItem("tourkit:progress:demo")!);
    expect(stored).toMatchObject({
      version: 2, stepId: "fill", revision: tutorialLessonRevision(original), stepIndex: 2,
      previousStepIds: ["intro", "open"], mode: "practice", aliases: { textField: { id: "field-1" } },
    });
    expect(readTutorialProgress("demo", "practice", original)).toMatchObject({
      stepIndex: 2, stepId: "fill", resolution: "same-revision", aliases: { textField: { id: "field-1" } },
    });
    expect(readTutorialProgress("demo", "autoplay", original)).toBeNull();
    expect(peekTutorialProgress("demo")).toEqual({ stepIndex: 2, stepId: "fill", mode: "practice", revision: tutorialLessonRevision(original) });
  });

  it("finds the saved step by ID in a revision that inserted or reordered steps", () => {
    saveAt(original, 2);
    expect(readTutorialProgress("demo", "practice", lessonOf("intro", "account", "open", "fill", "save", "share")))
      .toMatchObject({ stepIndex: 3, stepId: "fill", resolution: "step-moved" });
    expect(readTutorialProgress("demo", "practice", lessonOf("intro", "fill", "open", "save", "share")))
      .toMatchObject({ stepIndex: 1, stepId: "fill", resolution: "step-moved" });
    // An authored revision that changed still resumes on a step that exists.
    expect(readTutorialProgress("demo", "practice", { ...original, revision: "rewritten" }))
      .toMatchObject({ stepIndex: 2, stepId: "fill", resolution: "step-moved" });
  });

  it("falls back to the nearest earlier step that remains, or the start, when the saved step is removed", () => {
    saveAt(original, 3);
    expect(readTutorialProgress("demo", "practice", lessonOf("intro", "open", "save-and-close", "share")))
      .toMatchObject({ stepIndex: 1, stepId: "open", resolution: "earlier-step" });
    expect(readTutorialProgress("demo", "practice", lessonOf("intro", "share", "open")))
      .toMatchObject({ stepIndex: 2, stepId: "open", resolution: "earlier-step" });
    // Only the first step survives: that is the start, so nothing to resume.
    expect(readTutorialProgress("demo", "practice", lessonOf("intro", "review", "share"))).toBeNull();
    expect(readTutorialProgress("demo", "practice", lessonOf("welcome", "share"))).toBeNull();
  });

  it("never resumes on the first step", () => {
    saveTutorialProgress("demo", { ...tutorialProgressPosition(original, 0), mode: "practice", aliases: {} });
    expect(readTutorialProgress("demo", "practice", original)).toBeNull();
    expect(peekTutorialProgress("demo")).toBeNull();
  });

  it("refuses to save a bare step number", () => {
    expect(() => saveTutorialProgress("demo", { stepIndex: 2, mode: "practice", aliases: {} } as never)).toThrow("step ID");
    expect(sessionStorage.getItem("tourkit:progress:demo")).toBeNull();
  });

  it("ignores malformed records instead of throwing", () => {
    sessionStorage.setItem("tourkit:progress:demo", "{not json");
    expect(readTutorialProgress("demo", "practice", original)).toBeNull();
    sessionStorage.setItem("tourkit:progress:demo", JSON.stringify({ stepIndex: "x" }));
    expect(readTutorialProgress("demo", "practice", original)).toBeNull();
    sessionStorage.setItem("tourkit:progress:demo", JSON.stringify({ stepId: 4, revision: "r", mode: "practice" }));
    expect(readTutorialProgress("demo", "practice", original)).toBeNull();
    sessionStorage.setItem("tourkit:progress:demo", JSON.stringify({ stepId: "fill", revision: "r", mode: "elsewhere" }));
    expect(readTutorialProgress("demo", "practice", original)).toBeNull();
    expect(peekTutorialProgress("demo")).toBeNull();
    expect(readTutorialProgress("demo", "practice", 5 as never)).toBeNull();
  });

  it("clears explicitly", () => {
    saveAt(original, 1);
    clearTutorialProgress("demo");
    expect(readTutorialProgress("demo", "practice", original)).toBeNull();
  });
});

describe("migrating step-number progress", () => {
  afterEach(() => sessionStorage.clear());
  const legacy = (record: Record<string, unknown>) => sessionStorage.setItem("tourkit:progress:demo", JSON.stringify(record));

  it("does not map an old step number it cannot tie to the lesson revision", () => {
    legacy({ stepIndex: 2, mode: "practice", aliases: { created: "p-1" }, savedAt: 1 });
    // A bare number could name any step of whichever revision wrote it.
    expect(readTutorialProgress("demo", "practice", original)).toBeNull();
    expect(peekTutorialProgress("demo")).toBeNull();
    const store = createTutorialProgressStore({ legacyRevision: () => "some-other-revision" });
    expect(store.read("demo", "practice", original)).toBeNull();
  });

  it("maps an old step number to its step ID when the host proves it is the same revision", () => {
    legacy({ stepIndex: 2, mode: "practice", aliases: { created: "p-1" }, savedAt: 1 });
    const store = createTutorialProgressStore({ legacyRevision: (id) => id === "demo" ? tutorialLessonRevision(original) : undefined });
    expect(store.read("demo", "practice", original)).toEqual({
      stepIndex: 2, stepId: "fill", mode: "practice", aliases: { created: "p-1" }, savedAt: 1, resolution: "migrated",
    });
    expect(store.read("demo", "autoplay", original)).toBeNull();
    expect(store.peek("demo")).toEqual({ stepIndex: 2, mode: "practice" });
    // The vouched revision no longer matches once the lesson changes.
    expect(store.read("demo", "practice", lessonOf("intro", "fill", "open", "save", "share"))).toBeNull();
    // Out of range or first-step numbers never resume.
    legacy({ stepIndex: 9, mode: "practice", aliases: {} });
    expect(store.read("demo", "practice", original)).toBeNull();
    legacy({ stepIndex: 0, mode: "practice", aliases: {} });
    expect(store.read("demo", "practice", original)).toBeNull();
  });

  it("rewrites a migrated run in the current format once it is saved again", () => {
    legacy({ stepIndex: 2, mode: "practice", aliases: {} });
    const store = createTutorialProgressStore({ legacyRevision: () => tutorialLessonRevision(original) });
    const resumed = store.read("demo", "practice", original)!;
    store.save("demo", { ...tutorialProgressPosition(original, resumed.stepIndex), mode: resumed.mode, aliases: resumed.aliases });
    expect(JSON.parse(sessionStorage.getItem("tourkit:progress:demo")!)).toMatchObject({ version: 2, stepId: "fill" });
    // Now independent of the host's vouching.
    expect(readTutorialProgress("demo", "practice", lessonOf("intro", "account", "open", "fill", "save", "share"))).toMatchObject({ stepId: "fill", stepIndex: 3 });
  });
});

describe("completion per mode", () => {
  afterEach(() => localStorage.clear());

  it("retains every mode a lesson was finished in, whichever finished last", () => {
    const store = createTutorialCompletionStore();
    store.mark("demo", "practice", { revision: "r1" });
    store.mark("demo", "autoplay");
    let record = store.read().demo;
    expect(record.mode).toBe("practice");
    expect(record.modes.practice).toMatchObject({ revision: "r1" });
    expect(record.modes.autoplay?.completedAt).toEqual(expect.any(Number));
    expect(tutorialCompletedModes(record)).toEqual(["practice", "autoplay"]);
    store.mark("demo", "practice", { revision: "r2" });
    record = store.read().demo;
    expect(record.modes.practice?.revision).toBe("r2");
    expect(record.modes.autoplay).toBeDefined();
  });

  it("summarizes a Watch-only completion as Watch until the lesson is practised", () => {
    const store = createTutorialCompletionStore();
    store.mark("demo", "autoplay");
    expect(store.read().demo).toMatchObject({ mode: "autoplay" });
    store.mark("demo", "practice");
    expect(store.read().demo).toMatchObject({ mode: "practice", completedAt: store.read().demo.modes.practice!.completedAt });
  });

  it("migrates single-mode records without losing them", () => {
    localStorage.setItem("tourkit:completions", JSON.stringify({
      practised: { completedAt: 100, mode: "practice" },
      watched: { completedAt: 200, mode: "autoplay" },
      broken: { completedAt: "yesterday", mode: "practice" },
    }));
    const store = createTutorialCompletionStore();
    expect(store.read()).toEqual({
      practised: { completedAt: 100, mode: "practice", modes: { practice: { completedAt: 100 } } },
      watched: { completedAt: 200, mode: "autoplay", modes: { autoplay: { completedAt: 200 } } },
    });
    // The first per-mode write keeps the migrated Practice completion.
    store.mark("practised", "autoplay");
    const record = store.read().practised;
    expect(record).toMatchObject({ completedAt: 100, mode: "practice", modes: { practice: { completedAt: 100 } } });
    expect(record.modes.autoplay).toBeDefined();
    const stored = JSON.parse(localStorage.getItem("tourkit:completions")!);
    // Older readers still see a summary completion.
    expect(stored.practised).toMatchObject({ completedAt: 100, mode: "practice" });
  });

  it("restores a mode an older build kept only in the summary fields", () => {
    localStorage.setItem("tourkit:completions", JSON.stringify({
      demo: { completedAt: 300, mode: "practice", modes: { autoplay: { completedAt: 250 } } },
    }));
    expect(createTutorialCompletionStore().read().demo.modes).toEqual({ practice: { completedAt: 300 }, autoplay: { completedAt: 250 } });
  });
});
