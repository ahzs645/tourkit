import { describe, expect, it } from "vitest";
import { parseOutline } from "../shared/outline";
import { captureResults, captureResultsFile, parseCaptureResults, startCaptureRun, withCaptureMove, type CaptureMove, type CaptureRun } from "./results";
import { createWrittenLesson, insertOnRoute, questionAnswers } from "./scene";
import { parseBrowserCapture } from "./validation";
import { pathMap, routedStep, stepRoutes } from "./path-map";
import type { BrowserCapturePackage, BrowserCaptureStep } from "./types";

const lesson = createWrittenLesson(parseOutline("1. Start\n2. Pick\n   [x] Right\n   [ ] Wrong | Look again.\n   [ ] Other\n3. End"));
const [start, pick, wrong, end] = lesson.steps as [BrowserCaptureStep, BrowserCaptureStep, BrowserCaptureStep, BrowserCaptureStep];
const [right, bad, other] = questionAnswers(pick).map((answer) => answer.nodeId) as [number, number, number];

const run = (...moves: CaptureMove[]): CaptureRun => {
  const made = moves.reduce(withCaptureMove, startCaptureRun(lesson, start.id));
  return { ...made, finished: moves.at(-1)?.to === null };
};
const straight = [{ step: start.id, to: pick.id }, { step: pick.id, right: true, answer: right, to: end.id }, { step: end.id, to: null }];

describe("learner results", () => {
  it("counts runs, first tries, answers and where people stop", () => {
    const astray = run(straight[0]!, { step: pick.id, right: false, answer: other }, { step: pick.id, right: false, answer: bad, to: wrong.id }, { step: wrong.id, to: pick.id },
      { step: pick.id, right: false, answer: bad, to: wrong.id }, { step: wrong.id, to: pick.id }, ...straight.slice(1));
    const left = run(straight[0]!, { step: pick.id, right: false, answer: bad, to: wrong.id });
    const results = captureResults(lesson, [run(...straight), astray, left]);
    expect(results).toMatchObject({ runs: 3, finished: 2, earlier: 0 });
    expect(results.steps.get(pick.id)).toEqual({ reached: 3, stopped: 0, tried: 3, right: 1, answers: new Map([[right, 2], [other, 1], [bad, 2]]) });
    expect(results.steps.get(wrong.id)).toMatchObject({ reached: 2, stopped: 1 });
    expect(results.went(pick.id, wrong.id)).toBe(2);
    expect(results.went(pick.id, start.id)).toBe(0);
  });

  it("keeps the latest record of a run and leaves out other lessons and runs that were watched", () => {
    const whole = run(...straight);
    const partial = { ...whole, finished: false, at: pick.id, moves: whole.moves.slice(0, 1) };
    expect(captureResults(lesson, [whole, partial, { ...run(), captureId: "another" }, { ...run(), watched: true }])).toMatchObject({ runs: 1, finished: 1 });
  });

  it("says when the answers were different", () => {
    const edited = { ...lesson, steps: lesson.steps.map((step) => step === pick ? { ...step, scene: { ...step.scene!, answers: step.scene!.answers!.map((answer) => ({ ...answer, label: `${answer.label}!` })) } } : step) };
    expect(captureResults(edited, [run(...straight)]).earlier).toBe(1);
    expect(captureResults({ ...lesson, title: "Renamed" }, [run(...straight)]).earlier).toBe(0);
  });

  it("reads its own file and refuses anything else", () => {
    const runs = [run(...straight)];
    expect(parseCaptureResults(captureResultsFile(runs))).toEqual(runs);
    expect(() => parseCaptureResults("name,score")).toThrow("not a results file");
    expect(() => parseCaptureResults(captureResultsFile([{ ...runs[0]!, name: "Ada" } as CaptureRun]))).toThrow("not a results file");
  });
});

describe("adding a step to a route", () => {
  /** Where every way out of every step leads, by title. */
  const ways = (capture: BrowserCapturePackage) => Object.fromEntries(capture.steps.map((step, index) =>
    [step.title, stepRoutes(capture.steps, index).map((route) => route.to === null ? "finish" : capture.steps.find((item) => item.id === route.to)?.title)]));
  const on = (capture: BrowserCapturePackage, from: string, to: string | null, kind: "reading" | "feedback" = "reading") => {
    const step = capture.steps.find((item) => item.title === from)!, target = to && capture.steps.find((item) => item.title === to)!.id;
    const routes = stepRoutes(capture.steps, capture.steps.indexOf(step)).filter((route) => route.to === target);
    const made = insertOnRoute(capture, { from: step.id, to: target, main: routes.some((route) => route.kind === "success"),
      connect: (edited, id) => routes.reduce<BrowserCaptureStep>((all, route) => ({ ...all, ...routedStep(all, route, id) }), edited) }, [{ title: "New", instruction: "" }], kind).capture;
    parseBrowserCapture(made);
    expect(pathMap(made).issues).toEqual([]);
    return made;
  };
  const before = ways(lesson);

  it("goes between two steps and leaves every other route alone", () => {
    const main = on(lesson, "Start", "Pick");
    expect(ways(main)).toEqual({ ...before, Start: ["New"], New: ["Pick"] });
    expect(main.steps.map((step) => step.title)).toEqual(["Start", "New", "Pick", "Not quite: Wrong", "End"]);
    expect(main.steps.some((step) => step.nextStepId && step.title !== "Not quite: Wrong")).toBe(false);
    expect(ways(on(lesson, "Pick", "End"))).toEqual({ ...before, Pick: ["New", "Not quite: Wrong"], New: ["End"] });
  });

  it("goes on a wrong answer's way without changing the right one's", () => {
    for (const kind of ["reading", "feedback"] as const) {
      expect(ways(on(lesson, "Pick", "Not quite: Wrong", kind))).toEqual({ ...before, Pick: ["End", "New"], New: ["Not quite: Wrong"] });
      expect(ways(on(lesson, "Not quite: Wrong", "Pick", kind))).toEqual({ ...before, "Not quite: Wrong": ["New"], New: ["Pick"] });
    }
  });

  it("goes after the last step, and between steps that are not neighbours", () => {
    expect(ways(on(lesson, "End", null))).toEqual({ ...before, End: ["New"], New: ["finish"] });
    const skips = { ...lesson, steps: lesson.steps.map((step) => step === start ? { ...step, nextStepId: end.id } : step === wrong ? { ...step, nextStepId: end.id } : step) };
    const made = insertOnRoute(skips, { from: start.id, to: end.id, main: true, connect: (step, id) => ({ ...step, nextStepId: id }) }, [{ title: "New", instruction: "" }]).capture;
    expect(ways(made)).toMatchObject({ Start: ["New"], New: ["End"], Pick: ["End", "Not quite: Wrong"] });
  });
});
