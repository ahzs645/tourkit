import { z } from "zod";
import { followingStep } from "./practice";
import { addWrittenSteps, answerFields, createWrittenLesson, newAnswer, type QuestionAnswer } from "./scene";
import type { BrowserCapturePackage, BrowserCaptureScene } from "./types";

const ACCENTS = { forest: "#006757", indigo: "#6142a3", blue: "#215e97" };
const id = z.string().min(1).max(160).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/);

/** A draft saved by the Tourkit Workshop prototype (`*.workshop.json`). */
const workshopSchema = z.strictObject({
  format: z.literal("tourkit-workshop"), version: z.literal(1), title: z.string().trim().min(1).max(200),
  theme: z.enum(["forest", "indigo", "blue"]), entry: id,
  steps: z.array(z.strictObject({
    id, kind: z.enum(["info", "choice", "coach", "finish"]), title: z.string().trim().min(1).max(200), body: z.string().max(4_000),
    routes: z.array(z.strictObject({ label: z.string().trim().min(1).max(200), to: id })).max(8),
  })).min(1).max(200),
}).refine(({ steps, entry }) => {
  const ids = new Set(steps.map(step => step.id));
  return ids.size === steps.length && ids.has(entry) && steps.every(step => step.routes.every(route => ids.has(route.to)));
}, "This Workshop draft has a duplicate step or a route to a missing one.");

export const isWorkshopDraft = (value: unknown): boolean => Boolean(value && typeof value === "object" && "format" in value && value.format === "tourkit-workshop");

/** Its first response is the right one, as in the prototype's own player. */
export function importWorkshopDraft(input: unknown, now = new Date()): BrowserCapturePackage {
  const draft = workshopSchema.parse(input);
  const blank = createWrittenLesson({ title: draft.title, steps: [{ title: draft.title, instruction: "" }], problems: [] }, now);
  const lesson = addWrittenSteps({ ...blank, events: blank.events.slice(0, 1), steps: [] }, 0, draft.steps.map(step => {
    const base = { id: step.id, title: step.title, instruction: step.body };
    const accent = ACCENTS[draft.theme];
    const scene = (kind: BrowserCaptureScene["kind"]) => ({ kind, accent });
    if (step.routes.length > 1) {
      const answers = step.routes.reduce<QuestionAnswer[]>((all, route) => [...all, { ...newAnswer(all, route.label), right: !all.length, ...(all.length ? { to: route.to } : {}) }], []);
      const { links, ...fields } = answerFields(answers, scene("question"));
      return { ...base, action: "click" as const, scored: true, ...fields, ...(links ? { links } : {}), nextStepId: step.routes[0]!.to };
    }
    return { ...base, action: "continue" as const, scene: scene(step.kind === "coach" ? "feedback" : "reading"),
      ...(step.routes[0] ? { nextStepId: step.routes[0].to } : { finishOnSuccess: true }) };
  }));
  // Name a destination only where it differs from simply going on.
  const steps = lesson.steps.map((step, index) => {
    const next = lesson.steps[followingStep(lesson.steps, index)]?.id;
    const { nextStepId, finishOnSuccess, ...rest } = step;
    if (step.scene?.kind === "feedback" || nextStepId !== next || Boolean(finishOnSuccess) !== (next === undefined)) return step;
    return rest;
  });
  return { ...lesson, steps, ...(draft.entry === steps[0]!.id ? {} : { manifest: { mode: "interface", entryStepId: draft.entry, requires: ["rrweb", "sandboxed-dom"] } }) };
}
