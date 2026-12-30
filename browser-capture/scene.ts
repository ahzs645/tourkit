import { textDirection } from "../core/translation";
import { outlineText, type Outline, type OutlineStep } from "../shared/outline";
import { followingStep } from "./practice";
import type { BrowserCaptureEvent, BrowserCapturePackage, BrowserCaptureScene, BrowserCaptureStep, JsonValue } from "./types";

const PAGE = { id: "tourkit-text", origin: "https://example.invalid", path: "/text" };
const SCREEN_GAP_MS = 1_000;
const ARTICLE = 11;
const TITLE = 13;
const LESSON = 9;
const FIRST_LINE = 100;
/** Answer elements are even, their text nodes odd. */
const FIRST_ANSWER = 10_000;
export const SCENE_ACCENT = "#1d4ed8";

const CSS = `*{box-sizing:border-box}html,body{margin:0;min-height:100%}body{background:#f4f6f9;color:#1b2536;font:17px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
header{padding:16px 36px;font-size:15px;font-weight:650;overflow-wrap:anywhere}main{padding:32px 36px}article{max-width:520px;background:#fff;border:1px solid #d9dfe8;border-radius:14px;padding:26px 28px}
h1{font-size:25px;line-height:1.3;margin:0;overflow-wrap:anywhere}p{margin:12px 0 0;color:#3d4a60;overflow-wrap:anywhere;white-space:pre-wrap}.answers{display:grid;gap:10px;margin-top:22px}
button{display:block;width:100%;min-height:48px;padding:11px 16px;text-align:start;font:inherit;font-weight:600;color:#1b2536;background:#fff;border:1.5px solid #8a97ab;border-radius:9px;cursor:pointer;overflow-wrap:anywhere}button:hover{background:#eef2f8}button:focus-visible{outline:3px solid #1b2536;outline-offset:2px}
@media(max-width:560px){header{padding:13px 18px}main{padding:18px}article{padding:20px}h1{font-size:22px}}`;

/** Black or white, whichever is easier to read on this colour. */
function inkOn(color: string): string {
  const [r, g, b] = [1, 3, 5].map(at => {
    const channel = parseInt(color.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.179 ? "#000000" : "#ffffff";
}

const text = (id: number, textContent: string): JsonValue => ({ type: 3, id, textContent });
const element = (id: number, tagName: string, attributes: Record<string, string>, childNodes: JsonValue[]): JsonValue => ({ type: 2, id, tagName, attributes, childNodes });

const paragraphs = (instruction: string) => instruction.split("\n").filter(line => line.trim());

function screen(lesson: string, step?: BrowserCaptureStep, language?: string): JsonValue {
  const accent = step?.scene?.accent ?? SCENE_ACCENT;
  const answers = step?.scene?.answers ?? [];
  return { type: 0, id: 1, childNodes: [
    { type: 1, id: 2, name: "html", publicId: "", systemId: "" },
    element(3, "html", language ? { lang: language, dir: textDirection(language) } : {}, [
      element(4, "head", {}, [element(5, "style", {}, [text(6, CSS)])]),
      element(7, "body", {}, step ? [
        element(8, "header", { style: `background:${accent};color:${inkOn(accent)}` }, [text(LESSON, lesson)]),
        element(10, "main", {}, [element(ARTICLE, "article", {}, [
          element(12, "h1", {}, [text(TITLE, step.title)]),
          ...paragraphs(step.instruction).map((line, index) => element(FIRST_LINE + index * 2, "p", {}, [text(FIRST_LINE + index * 2 + 1, line)])),
          ...(answers.length ? [element(14, "div", { class: "answers", role: "group", "aria-label": "Answers" }, answers.map(answer =>
            element(answer.nodeId, "button", { type: "button" }, [text(answer.nodeId + 1, answer.label)])))] : []),
        ])]),
      ] : []),
    ]),
  ] };
}

/** The part of a written screen that a step card stands beside. Its answers would give the right one away. */
export const sceneAnchor = (step: BrowserCaptureStep) => ({ nodeId: ARTICLE, ...(step.sourceDocumentId ? { documentId: step.sourceDocumentId } : {}) });

const snapshot = (event: BrowserCaptureEvent, node: JsonValue): BrowserCaptureEvent => ({ ...event, data: { node, initialOffset: { left: 0, top: 0 } } });

/**
 * Written screens copy text from their step, so redraw those whose step or
 * lesson title changed, and empty those whose step was deleted.
 */
export function syncScenes(capture: BrowserCapturePackage, previous?: BrowserCapturePackage | null): BrowserCapturePackage {
  const before = new Map(previous?.id === capture.id ? previous.steps.map(step => [step.id, step]) : []);
  const redrawn = new Map<number, JsonValue>();
  for (const step of capture.steps) {
    const known = before.get(step.id);
    before.delete(step.id);
    if (step.scene && step.snapshotIndex !== undefined && (known !== step || previous?.title !== capture.title || previous.language !== capture.language)) redrawn.set(step.snapshotIndex, screen(capture.title, step, capture.language));
  }
  for (const step of before.values()) if (step.scene && step.snapshotIndex !== undefined && !redrawn.has(step.snapshotIndex)) redrawn.set(step.snapshotIndex, screen("", undefined));
  if (!redrawn.size) return capture;
  return { ...capture, events: capture.events.map((event, index) => redrawn.has(index) && event.type === 2 ? snapshot(event, redrawn.get(index)!) : event) };
}

const newId = () => `text-${crypto.randomUUID()}`;
type WrittenStep = Omit<BrowserCaptureStep, "atMs" | "snapshotIndex" | "sourceDocumentId">;

/** Insert steps at a list position, each with a screen at the end of the recording. */
export function addWrittenSteps(capture: BrowserCapturePackage, at: number, written: readonly WrittenStep[]): BrowserCapturePackage {
  const pages = [...(capture.pages?.length ? capture.pages : [{ id: "tourkit-recording", origin: "https://capture.invalid", path: "/" }])];
  // An edit that named no page meant the only page. Say so before adding another.
  const elementEdits = capture.elementEdits?.map(edit => edit.stepId || edit.target.documentId ? edit : { ...edit, target: { ...edit.target, documentId: pages[0]!.id } });
  if (!pages.some(page => page.id === PAGE.id)) pages.push(PAGE);
  const events = [...capture.events];
  const origin = events[0]!.timestamp;
  const steps = written.map((step): BrowserCaptureStep => {
    const timestamp = events.at(-1)!.timestamp + SCREEN_GAP_MS;
    events.push({ type: 5, timestamp, data: { tag: "tourkit-document", payload: { documentId: PAGE.id } } },
      { type: 4, timestamp, data: { href: PAGE.origin + PAGE.path, width: capture.viewport.width, height: capture.viewport.height } },
      snapshot({ type: 2, timestamp, data: null }, null));
    const place = <T extends { nodeId: number }>(target: T) => ({ ...target, documentId: PAGE.id });
    return { ...step, atMs: timestamp - origin, snapshotIndex: events.length - 1, sourceDocumentId: PAGE.id,
      ...(step.target ? { target: place(step.target) } : {}), ...(step.links ? { links: step.links.map(link => ({ ...link, target: place(link.target) })) } : {}) };
  });
  return syncScenes({ ...capture, pages, events, ...(elementEdits ? { elementEdits } : {}), updatedAt: new Date().toISOString(),
    steps: [...capture.steps.slice(0, at), ...steps, ...capture.steps.slice(at)] }, capture);
}

export interface QuestionAnswer { nodeId: number; label: string; right: boolean; /** Where a wrong answer leads; without one the learner tries again. */ to?: string }

export function questionAnswers(step: BrowserCaptureStep): QuestionAnswer[] {
  return (step.scene?.answers ?? []).map(({ nodeId, label }) => {
    const to = step.links?.find(link => link.target.nodeId === nodeId)?.stepId;
    return { nodeId, label, right: step.target?.nodeId === nodeId, ...(to ? { to } : {}) };
  });
}

/** The step fields that hold these answers. Exactly one should be right. */
export function answerFields(answers: readonly QuestionAnswer[], scene: BrowserCaptureScene, documentId?: string): Pick<BrowserCaptureStep, "scene" | "target" | "links"> {
  const target = ({ nodeId, label }: QuestionAnswer) => ({ nodeId, ...(documentId ? { documentId } : {}), role: "button", label });
  const right = answers.find(answer => answer.right) ?? answers[0]!;
  const links = answers.flatMap(answer => answer !== right && answer.to ? [{ target: target(answer), stepId: answer.to }] : []);
  return { scene: { ...scene, answers: answers.map(({ nodeId, label }) => ({ nodeId, label })) }, target: target(right), links: links.length ? links : undefined };
}

export function newAnswer(answers: readonly QuestionAnswer[], label: string): QuestionAnswer {
  return { nodeId: Math.max(FIRST_ANSWER - 2, ...answers.map(answer => answer.nodeId)) + 2, label, right: false };
}

const reading = (step: OutlineStep, kind: "reading" | "feedback" = "reading"): WrittenStep => ({
  id: newId(), title: step.title, instruction: step.instruction, action: "continue", scene: { kind },
});

export function feedbackStep(answer: string, instruction: string, questionId: string): WrittenStep {
  const [, title, body] = /^(.+?\S)\s+\|\s+(.+)$/s.exec(instruction) ?? ["", `Not quite: ${answer}`.slice(0, 200), instruction];
  return { ...reading({ title: title!, instruction: body! }, "feedback"), nextStepId: questionId };
}

function questionSteps(step: OutlineStep): WrittenStep[] {
  const id = newId();
  const feedback: WrittenStep[] = [];
  const answers = (step.answers ?? []).reduce<QuestionAnswer[]>((all, { label, right, feedback: text }) => {
    const shown = !right && text ? feedbackStep(label, text, id) : undefined;
    if (shown) feedback.push(shown);
    return [...all, { ...newAnswer(all, label), right, ...(shown ? { to: shown.id } : {}) }];
  }, []);
  const { links, ...fields } = answerFields(answers, { kind: "question" });
  return [{ id, title: step.title, instruction: step.instruction, action: "click", scored: true, ...fields, ...(links ? { links } : {}) }, ...feedback];
}

/** The step before a new one: its question when feedback is selected. */
export function insertionPoint(steps: readonly BrowserCaptureStep[], afterId?: string): { anchor: number; at: number } {
  let anchor = afterId ? steps.findIndex(step => step.id === afterId) : steps.length - 1;
  while (anchor > 0 && steps[anchor]!.scene?.kind === "feedback") anchor--;
  let at = anchor + 1;
  while (steps[at]?.scene?.kind === "feedback") at++;
  return { anchor, at };
}

/** Some of the ways out of a step, where new steps can go between. */
export interface RoutePlace {
  from: string;
  /** Where they lead now, and null at the end of the lesson. */
  to: string | null;
  /** The step's own way on, not a wrong answer or another detour. */
  main: boolean;
  /** The step's fields once these routes lead to another step. */
  connect: (step: BrowserCaptureStep, to: string) => Partial<BrowserCaptureStep>;
}

/** Puts steps on a route. Every other route goes on leading where it did. */
export function insertOnRoute(capture: BrowserCapturePackage, place: RoutePlace, steps: readonly OutlineStep[], kind: "reading" | "feedback" = "reading"): { capture: BrowserCapturePackage; firstId: string } {
  const accent = capture.steps.find(step => step.scene?.accent)?.scene?.accent;
  const groups = steps.map(step => step.answers?.length ? questionSteps(step) : [reading(step, kind)]);
  const written = groups.flat().map(step => accent ? { ...step, scene: { ...step.scene!, accent } } : step);
  const firstId = groups[0]![0]!.id, lastId = groups.at(-1)![0]!.id;
  const from = capture.steps.findIndex(step => step.id === place.from), to = capture.steps.findIndex(step => step.id === place.to);
  // A detour's steps stay together, so a new one goes just before the step it leads to.
  const at = kind === "reading" && !place.main && to > from ? to : insertionPoint(capture.steps, place.from).at;
  const next = addWrittenSteps(capture, at, written);
  const names = (step: BrowserCaptureStep, index: number, id: string | null): BrowserCaptureStep => {
    const { nextStepId: _next, finishOnSuccess: _finish, ...rest } = step;
    const following = next.steps[followingStep(next.steps, index)]?.id ?? null;
    return following === id ? rest : id ? { ...rest, nextStepId: id } : { ...rest, finishOnSuccess: true };
  };
  return { firstId, capture: { ...next, steps: next.steps.map((step, index) => {
    if (step.id === lastId) return names(step, index, place.to);
    if (step.id === place.from) {
      const connected = Object.fromEntries(Object.entries({ ...step, ...place.connect(step, firstId) }).filter(([, value]) => value !== undefined)) as unknown as BrowserCaptureStep;
      if (connected.nextStepId === firstId) return names(connected, index, firstId);
      step = connected;
    }
    const old = capture.steps.findIndex(item => item.id === step.id);
    if (old < 0 || step.nextStepId || step.finishOnSuccess) return step;
    return names(step, index, capture.steps[followingStep(capture.steps, old)]?.id ?? null);
  }) } };
}

/** Steps written after another one go where it went. */
export function insertOutline(capture: BrowserCapturePackage, steps: readonly OutlineStep[], afterId?: string): { capture: BrowserCapturePackage; firstId: string } {
  const groups = steps.map(step => step.answers?.length ? questionSteps(step) : [reading(step)]);
  const { anchor, at } = insertionPoint(capture.steps, afterId);
  const before = capture.steps[anchor];
  const accent = capture.steps.find(step => step.scene?.accent)?.scene?.accent;
  const last = groups.at(-1)![0]!;
  if (before?.nextStepId) last.nextStepId = before.nextStepId;
  if (before?.finishOnSuccess) last.finishOnSuccess = true;
  const existing = capture.steps.map((step, index) => {
    if (index !== anchor) return step;
    const { nextStepId: _next, finishOnSuccess: _finish, ...rest } = step;
    return rest;
  });
  const written = groups.flat().map(step => accent ? { ...step, scene: { ...step.scene!, accent } } : step);
  return { capture: addWrittenSteps({ ...capture, steps: existing }, at, written), firstId: groups[0]![0]!.id };
}

export function emptyLesson(title: string, now = new Date()): BrowserCapturePackage {
  const viewport = { width: 960, height: 600 };
  return {
    format: "tourkit-browser-capture", version: 1, id: `text-lesson-${crypto.randomUUID()}`, title, createdAt: now.toISOString(), updatedAt: now.toISOString(),
    engine: { name: "rrweb", version: "2.2.2" }, viewport, privacy: { mode: "reviewed", notes: "Written in Capture Studio, without captured data." }, pages: [PAGE],
    events: [{ type: 4, timestamp: now.getTime(), data: { href: PAGE.origin + PAGE.path, ...viewport } }], steps: [], warnings: [],
  };
}

export function createWrittenLesson(outline: Outline, now = new Date()): BrowserCapturePackage {
  if (outline.problems.length) throw new Error(outline.problems[0]);
  if (!outline.steps.length) throw new Error("Write at least one step.");
  return insertOutline(emptyLesson(outline.title || "Untitled lesson", now), outline.steps).capture;
}

/** The written steps of a lesson as text, to reuse them in another one. */
export function writtenOutline(capture: BrowserCapturePackage): string {
  const byId = new Map(capture.steps.map(step => [step.id, step]));
  return outlineText(capture.steps.filter(step => step.scene && step.scene.kind !== "feedback" && !step.disabled).map(step => ({
    title: step.title, instruction: step.instruction,
    ...(step.scene!.kind === "question" ? { answers: questionAnswers(step).map(({ label, right, to }) => {
      const feedback = to ? byId.get(to) : undefined;
      return { label, right, ...(feedback?.scene?.kind === "feedback" ? { feedback: `${feedback.title} | ${feedback.instruction || feedback.title}` } : {}) };
    }) } : {}),
  })));
}

/** Change a written screen's text where it comes from: the lesson, the step or an answer. */
export function editSceneText(capture: BrowserCapturePackage, stepId: string, nodeId: number, value: string): BrowserCapturePackage {
  if (nodeId === LESSON) return { ...capture, title: value };
  return { ...capture, steps: capture.steps.map(step => {
    if (step.id !== stepId || !step.scene) return step;
    if (nodeId === TITLE) return { ...step, title: value };
    if (nodeId < FIRST_ANSWER) {
      const lines = paragraphs(step.instruction);
      lines[(nodeId - 1 - FIRST_LINE) / 2] = value;
      return { ...step, instruction: lines.join("\n") };
    }
    const answers = questionAnswers(step).map(answer => answer.nodeId === nodeId - 1 ? { ...answer, label: value } : answer);
    const { links, ...fields } = answerFields(answers, step.scene, step.sourceDocumentId);
    return { ...step, ...fields, ...(links ? { links } : {}) };
  }) };
}
