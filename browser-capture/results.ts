import { z } from "zod";
import { deriveTutorialLessonRevision } from "../core/lesson-revision";
import type { BrowserCapturePackage } from "./types";

/** One thing a learner did on a step. */
export interface CaptureMove {
  step: string;
  /** Whether it was what a scored step asks for. */
  right?: boolean;
  /** The answer they chose, by its `nodeId`. */
  answer?: number;
  /** They asked to be shown. */
  shown?: true;
  /** Where it led, and null at the end of the lesson. Absent when they stayed on the step. */
  to?: string | null;
}

/** One go at a lesson in Practice. It holds no name, no time and nothing they typed. */
export interface CaptureRun {
  /** Random. A later record with the same ID replaces the earlier one. */
  id: string;
  captureId: string;
  /** Which version of the lesson it was: see `captureResultsRevision`. */
  revision: string;
  /** The step the learner is on. */
  at: string;
  finished: boolean;
  /** Watch moved the lesson along, so what follows is not the learner's. */
  watched?: true;
  moves: CaptureMove[];
}

const MOST_MOVES = 2_000;
const FORMAT = "tourkit-capture-results";
const id = z.string().min(1).max(200);
const runSchema = z.strictObject({
  id, captureId: id, revision: id, at: id, finished: z.boolean(), watched: z.literal(true).optional(),
  moves: z.array(z.strictObject({
    step: id, right: z.boolean().optional(), answer: z.number().int().nonnegative().optional(), shown: z.literal(true).optional(), to: id.nullable().optional(),
  })).max(MOST_MOVES),
});
const fileSchema = z.strictObject({ format: z.literal(FORMAT), version: z.literal(1), runs: z.array(runSchema).max(100_000) });

/** Changes with the steps, their order and the answers, but not with other text. */
export const captureResultsRevision = (capture: BrowserCapturePackage): string => deriveTutorialLessonRevision(
  capture.steps.filter((step) => !step.disabled).flatMap((step) => [step.id, ...step.scene?.answers ? [JSON.stringify([step.target?.nodeId, step.scene.answers])] : []]));

export const startCaptureRun = (capture: BrowserCapturePackage, at: string): CaptureRun =>
  // randomUUID is missing from pages served over plain HTTP.
  ({ id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join(""), captureId: capture.id, revision: captureResultsRevision(capture), at, finished: false, moves: [] });

export const withCaptureMove = (run: CaptureRun, move: CaptureMove): CaptureRun =>
  run.moves.length < MOST_MOVES ? { ...run, at: move.to ?? run.at, moves: [...run.moves, move] } : run;

/** A run kept with a learner's progress, if it is still one. */
export const readCaptureRun = (value: unknown): CaptureRun | undefined => runSchema.safeParse(value).data;

export const captureResultsFile = (runs: readonly CaptureRun[]): string => JSON.stringify({ format: FORMAT, version: 1, runs });

export function parseCaptureResults(text: string): CaptureRun[] {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error("This is not a results file."); }
  const file = fileSchema.safeParse(value);
  if (!file.success) throw new Error("This is not a results file, or a newer Tourkit made it.");
  return file.data.runs;
}

export interface CaptureStepResults {
  /** Runs that came to this step. */
  reached: number;
  /** Runs that went no further and did not finish. */
  stopped: number;
  /** Runs that tried a scored step, and those whose first try was right. */
  tried: number;
  right: number;
  /** Runs in which each answer was chosen, by its `nodeId`. */
  answers: ReadonlyMap<number, number>;
}

export interface CaptureResults {
  runs: number;
  finished: number;
  /** How many of them took a version with other steps or answers. */
  earlier: number;
  steps: ReadonlyMap<string, CaptureStepResults>;
  /** Runs that went from one step to another. */
  went: (from: string, to: string) => number;
}

/** Counts runs, not clicks: choosing the same answer twice in a run counts once. */
export function captureResults(capture: BrowserCapturePackage, runs: readonly CaptureRun[]): CaptureResults {
  const latest = new Map<string, CaptureRun>();
  for (const run of runs) if (run.captureId === capture.id) {
    const known = latest.get(run.id);
    if (!known || run.moves.length >= known.moves.length) latest.set(run.id, run);
  }
  const counted = [...latest.values()].filter((run) => !run.watched);
  const revision = captureResultsRevision(capture);
  const steps = new Map(capture.steps.map((step) => [step.id, { reached: 0, stopped: 0, tried: 0, right: 0, answers: new Map<number, number>() }]));
  const lines = new Map<string, number>();
  const line = (from: string, to: string) => JSON.stringify([from, to]);
  for (const run of counted) {
    for (const id of new Set([run.at, ...run.moves.flatMap((move) => [move.step, ...move.to ? [move.to] : []])])) { const step = steps.get(id); if (step) step.reached++; }
    if (!run.finished) { const step = steps.get(run.at); if (step) step.stopped++; }
    for (const key of new Set(run.moves.flatMap((move) => move.to ? [line(move.step, move.to)] : []))) lines.set(key, (lines.get(key) ?? 0) + 1);
    const tried = new Set<string>(), chosen = new Set<string>();
    for (const move of run.moves) {
      const step = steps.get(move.step);
      if (!step) continue;
      if (move.right !== undefined && !tried.has(move.step)) { tried.add(move.step); step.tried++; if (move.right) step.right++; }
      const answer = `${move.step} ${move.answer}`;
      if (move.answer !== undefined && !chosen.has(answer)) { chosen.add(answer); step.answers.set(move.answer, (step.answers.get(move.answer) ?? 0) + 1); }
    }
  }
  return {
    runs: counted.length, finished: counted.filter((run) => run.finished).length, earlier: counted.filter((run) => run.revision !== revision).length,
    steps, went: (from, to) => lines.get(line(from, to)) ?? 0,
  };
}
