// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { applyCaptureTextBatch, duplicateCaptureStep, removeCaptureStep, updateCaptureStep } from "../browser-capture-studio/model";
import { captureReadingMarkdown } from "../browser-capture-studio/reading-export";
import { joinRecording } from "../browser-capture-studio/recording-tools";
import { createCaptureStudioSample } from "../browser-capture-studio/sample";
import { parseOutline } from "../shared/outline";
import { exportBrowserCaptureZip, importBrowserCapture } from "./archive";
import { captureCoverage } from "./coverage";
import { pathMap } from "./path-map";
import { destination, followingStep } from "./practice";
import { answerFields, createWrittenLesson, insertOutline, questionAnswers, syncScenes, writtenOutline } from "./scene";
import type { BrowserCapturePackage } from "./types";
import { parseBrowserCapture } from "./validation";

const TEXT = `1. Open Users
2. Which role fits a new member?
   They only write pages.
   [ ] Administrator | Administrators can delete the site.
   [x] Editor
3. Invite the member`;

const lesson = () => createWrittenLesson(parseOutline(TEXT));
const titles = (capture: BrowserCapturePackage) => capture.steps.map(step => step.title);
const screenText = (capture: BrowserCapturePackage, index: number) => JSON.stringify(capture.events[capture.steps[index]!.snapshotIndex!]!.data);
const next = (capture: BrowserCapturePackage, index: number, practice = true) => destination(capture.steps, index, new Map(), practice).index;

describe("written lessons", () => {
  it("draws each screen from its step and keeps feedback off the main path", () => {
    const capture = parseBrowserCapture(lesson());
    expect(titles(capture)).toEqual(["Open Users", "Which role fits a new member?", "Not quite: Administrator", "Invite the member"]);
    const [, question, feedback] = capture.steps;
    expect(questionAnswers(question!)).toMatchObject([{ label: "Administrator", right: false, to: feedback!.id }, { label: "Editor", right: true }]);
    expect(feedback!.nextStepId).toBe(question!.id);
    expect([next(capture, 1), next(capture, 1, false), next(capture, 2)]).toEqual([3, 3, 1]);
    expect(screenText(capture, 1)).toContain("Editor");
    expect(captureCoverage(capture).findings).toEqual([]);
  });

  it("redraws only what an edit changes and empties the screen of a deleted step", () => {
    const capture = lesson();
    const edited = syncScenes(updateCaptureStep(capture, capture.steps[0]!.id, { title: "Open the Users page" }), capture);
    expect(screenText(edited, 0)).toContain("Open the Users page");
    expect(edited.events[capture.steps[3]!.snapshotIndex!]).toBe(capture.events[capture.steps[3]!.snapshotIndex!]);
    const renamed = syncScenes({ ...capture, title: "New name" }, capture);
    expect(capture.steps.every((_, index) => screenText(renamed, index).includes("New name"))).toBe(true);
    const removed = syncScenes(removeCaptureStep(capture, capture.steps[2]!.id), capture);
    expect(JSON.stringify(removed.events)).not.toContain("Administrators can delete");
    expect(questionAnswers(removed.steps[1]!)[0]).toEqual({ nodeId: expect.any(Number), label: "Administrator", right: false });
    expect(parseBrowserCapture(removed).steps).toHaveLength(3);
  });

  it("survives saving and reopening unchanged", async () => {
    const capture = lesson();
    expect(await importBrowserCapture(await exportBrowserCaptureZip(capture))).toEqual(parseBrowserCapture(capture));
  });

  it("replaces found text in the step, not on top of it", () => {
    const capture = lesson();
    const step = capture.steps[1]!;
    const target = { nodeId: 0, documentId: step.sourceDocumentId! };
    const edited = applyCaptureTextBatch(capture, [
      { stepId: step.id, target, nodeId: 13, text: "Which role fits?" },
      { stepId: step.id, target, nodeId: 101, text: "They write." },
      { stepId: step.id, target, nodeId: questionAnswers(step)[1]!.nodeId + 1, text: "Author" },
    ]);
    expect(edited.textEdits).toEqual([]);
    expect(edited.steps[1]).toMatchObject({ title: "Which role fits?", instruction: "They write.", target: { label: "Author" } });
    expect(questionAnswers(edited.steps[1]!)[1]!.label).toBe("Author");
  });

  it("reuses the same steps twice without sharing identities or destinations", () => {
    const capture = lesson();
    const text = writtenOutline(capture);
    const twice = insertOutline(capture, parseOutline(text).steps).capture;
    expect(new Set(twice.steps.map(step => step.id)).size).toBe(8);
    const copied = twice.steps.slice(4);
    expect(copied.map(step => [step.title, step.instruction])).toEqual(capture.steps.map(step => [step.title, step.instruction]));
    const own = new Set(copied.map(step => step.id));
    expect(copied.flatMap(step => [step.nextStepId, ...(step.links ?? []).map(link => link.stepId)]).filter(Boolean).every(id => own.has(id!))).toBe(true);
    expect(captureCoverage(parseBrowserCapture(twice)).findings).toEqual([]);
    expect(writtenOutline(twice).split("\n")).toHaveLength(text.split("\n").length * 2);
  });

  it("prints a question with its answers and leaves feedback out", () => {
    const guide = captureReadingMarkdown(lesson());
    expect(guide).toContain("✓ Editor");
    expect(guide).not.toContain("Not quite");
  });
});

describe("written steps in a recording", () => {
  it("go where the step before them went, and leave the recorded steps alone", () => {
    const recorded = createCaptureStudioSample();
    recorded.steps[0]!.nextStepId = "save";
    recorded.elementEdits = [{ id: "all", target: { nodeId: 11 }, color: "#112233" }];
    const { capture } = insertOutline(recorded, parseOutline(TEXT).steps, "open");
    const parsed = parseBrowserCapture(capture);
    expect(parsed.steps.map(step => step.id).filter(id => recorded.steps.some(step => step.id === id))).toEqual(["open", "name", "save", "result"]);
    expect(parsed.steps[0]!.nextStepId).toBeUndefined();
    expect(parsed.steps[4]).toMatchObject({ title: "Invite the member", nextStepId: "save" });
    expect(parsed.events.slice(0, recorded.events.length)).toEqual(recorded.events);
    // The recording's page-wide edit must not restyle a written page.
    expect(parsed.elementEdits![0]!.target.documentId).toBe("sample");
  });

  it("adds a page for a recording that never named one", () => {
    const { pages: _pages, ...recorded } = createCaptureStudioSample();
    const parsed = parseBrowserCapture(insertOutline(recorded, [{ title: "Read this", instruction: "" }], "open").capture);
    expect(parsed.pages!.map(page => page.id)).toEqual(["tourkit-recording", "tourkit-text"]);
  });

  it("join another recording with their screens intact", () => {
    const take = lesson();
    const base = { ...createCaptureStudioSample(), viewport: take.viewport };
    const joined = joinRecording(base, take);
    const retitled = syncScenes(updateCaptureStep(joined, joined.steps[5]!.id, { title: "Which role?" }), joined);
    expect(screenText(parseBrowserCapture(retitled), 5)).toContain("Which role?");
    expect(joined.steps[5]!.links![0]!.stepId).toBe(joined.steps[6]!.id);
  });

  it("duplicate and delete without breaking the path through them", () => {
    const recorded = createCaptureStudioSample();
    Object.assign(recorded.steps[0]!, { nextStepId: "save" });
    recorded.textEdits = [{ stepId: "open", target: { nodeId: 11 }, nodeId: 12, text: "Add" }];
    const { capture, id } = duplicateCaptureStep(recorded, "open");
    expect(capture.steps.map(step => step.id)).toEqual(["open", id, "name", "save", "result"]);
    expect([capture.steps[0]!.nextStepId, capture.steps[1]!.nextStepId]).toEqual([undefined, "save"]);
    expect(capture.textEdits!.map(edit => edit.stepId)).toEqual(["open", id]);
    capture.steps[0]!.nextStepId = id;
    expect(removeCaptureStep(parseBrowserCapture(capture), id).steps[0]!.nextStepId).toBe("save");
    const question = lesson();
    const copy = duplicateCaptureStep(question, question.steps[1]!.id);
    expect(titles(copy.capture)[3]).toBe("Which role fits a new member? (copy)");
    expect(captureCoverage(parseBrowserCapture(copy.capture)).findings).toEqual([]);
  });
});

describe("path map", () => {
  it("runs the main path down the first column with branches beside it", () => {
    const { nodes, issues, rows, columns } = pathMap(lesson());
    expect(nodes.map(node => [node.row, node.column])).toEqual([[0, 0], [1, 0], [2, 1], [2, 0]]);
    expect([rows, columns, issues]).toEqual([3, 2, []]);
    expect(nodes[1]!.routes.map(route => [route.kind, route.label])).toEqual([["success", "Editor"], ["link", "Administrator"]]);
  });

  it("puts a step below every branch that rejoins it, and calls only a real loop a loop", () => {
    const capture = createWrittenLesson(parseOutline(["1. Pick", "   [x] Right", "   [ ] Wrong | Look again.", "2. Confirm", "3. Done"].join("\n")));
    const [pick, wrong, confirm, done] = capture.steps;
    // The wrong answer takes a detour of three steps and then rejoins the main path.
    const detour = [1, 2].map(at => ({ ...structuredClone(done!), id: `detour-${at}`, nextStepId: at === 1 ? "detour-2" : confirm!.id }));
    done!.finishOnSuccess = true;
    wrong!.nextStepId = "detour-1";
    capture.steps.push(...detour);
    const { nodes, issues } = pathMap(capture);
    expect(nodes.map(node => [node.row, node.column])).toEqual([[0, 0], [1, 1], [4, 0], [5, 0], [2, 1], [3, 1]]);
    expect([nodes.flatMap(node => node.loops), issues]).toEqual([[], []]);
    detour[1]!.nextStepId = pick!.id;
    expect(pathMap(capture).nodes.map(node => node.loops)).toEqual([[], [], [], [], [], [pick!.id]]);
  });

  it("allows a retry loop with a way out and reports one without", () => {
    const capture = lesson();
    const trapped = structuredClone(capture);
    trapped.steps[1]!.nextStepId = trapped.steps[2]!.id;
    expect(pathMap(trapped).issues.map(issue => issue.message)).toEqual([
      "Open Users never leads to the end of the lesson.", "Which role fits a new member? never leads to the end of the lesson.",
      "Not quite: Administrator never leads to the end of the lesson.", "Invite the member is unreachable in practice.",
    ]);
    const hidden = updateCaptureStep(capture, capture.steps[2]!.id, { disabled: true });
    expect(pathMap(hidden).issues.map(issue => issue.message)).toEqual(["Which role fits a new member? points to an unavailable step."]);
  });

  it("reports a question nobody can answer sensibly", () => {
    const capture = lesson();
    const step = capture.steps[1]!;
    const [first, second] = questionAnswers(step);
    const issues = (answers: Parameters<typeof answerFields>[0]) => pathMap(updateCaptureStep(capture, step.id, answerFields(answers, step.scene!))).issues.map(issue => issue.message);
    expect(issues([first!, { ...second!, label: "Administrator" }])).toEqual(["Which role fits a new member? lists the same answer twice."]);
    expect(issues([first!, { ...second!, label: " " }])).toEqual(["Which role fits a new member? has an answer without text."]);
    expect(() => parseBrowserCapture({ ...capture, steps: capture.steps.map(item => item === step ? { ...item, target: { nodeId: 3 } } : item) })).toThrow("one of its answers");
  });

  it("lays out a long lesson once, whatever its loops", () => {
    const capture = createWrittenLesson({ steps: Array.from({ length: 200 }, (_, index) => ({ title: `Step ${index}`, instruction: "" })), problems: [] });
    capture.steps.forEach((step, index) => { if (index % 7 === 6) step.links = [{ target: { nodeId: 1 }, stepId: capture.steps[(index * 13) % 200]!.id }]; });
    const { nodes, columns, issues } = pathMap(capture);
    expect(new Set(nodes.map(node => `${node.row}:${node.column}`)).size).toBe(200);
    expect([columns, issues]).toEqual([1, []]);
    const deep = { steps: Array.from({ length: 2_000 }, (_, index) => ({ ...capture.steps[0]!, id: `s${index}`, links: undefined })) };
    expect(pathMap(deep).rows).toBe(2_000);
  });
});

describe("Workshop drafts", () => {
  const draft = { format: "tourkit-workshop", version: 1, title: "Match photos", theme: "forest", entry: "start", steps: [
    { id: "start", kind: "info", title: "Look", body: "Two photos.", routes: [{ label: "Go", to: "pick" }] },
    { id: "pick", kind: "choice", title: "Which feature?", body: "", routes: [{ label: "Door", to: "done" }, { label: "Bin", to: "hint" }] },
    { id: "hint", kind: "coach", title: "Bins move", body: "Look again.", routes: [{ label: "Retry", to: "pick" }] },
    { id: "done", kind: "finish", title: "Matched", body: "", routes: [] },
  ] };

  it("open as editable written lessons", async () => {
    const capture = await importBrowserCapture(new Blob([JSON.stringify(draft)]));
    expect(capture.steps.map(step => [step.id, step.scene!.kind, step.nextStepId])).toEqual([["start", "reading", undefined], ["pick", "question", undefined], ["hint", "feedback", "pick"], ["done", "reading", undefined]]);
    expect(questionAnswers(capture.steps[1]!)).toMatchObject([{ label: "Door", right: true }, { label: "Bin", to: "hint" }]);
    expect(captureCoverage(capture).findings).toEqual([]);
    expect(followingStep(capture.steps, 1)).toBe(3);
    expect(screenText(capture, 0)).toContain("#006757");
  });

  it("are refused when a route leads nowhere", async () => {
    const broken = JSON.stringify(draft).replace('"to":"hint"', '"to":"gone"');
    await expect(importBrowserCapture(new Blob([broken]))).rejects.toThrow("missing one");
  });
});
