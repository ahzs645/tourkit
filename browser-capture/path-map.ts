import { entryStep, followingStep } from "./practice";
import type { BrowserCapturePackage, BrowserCaptureStep } from "./types";

/**
 * Where a step can lead. `to` is null at the end of the lesson and undefined
 * where the learner stays on the step.
 */
export interface StepRoute {
  kind: "success" | "retry" | "link" | "hotspot";
  to: string | null | undefined;
  /** No destination is named: the lesson goes on to the following step. */
  implicit?: boolean;
  label?: string;
  /** Position in the step's `links` or `rules`. */
  at?: number;
}

export function stepRoutes(steps: readonly BrowserCaptureStep[], index: number): StepRoute[] {
  const step = steps[index]!;
  const answer = step.scene?.kind === "question" ? step.target?.label : undefined;
  return [
    { kind: "success", to: step.finishOnSuccess ? null : step.nextStepId ?? steps[followingStep(steps, index)]?.id ?? null,
      ...(step.finishOnSuccess || step.nextStepId ? {} : { implicit: true }), ...(answer ? { label: answer } : {}) },
    ...(step.condition ? [{ kind: "retry" as const, to: step.condition.otherwise }] : []),
    ...(step.links ?? []).map((link, at) => ({ kind: "link" as const, to: link.stepId, label: link.target.label, at })),
    ...(step.rules ?? []).flatMap((rule, at) => rule.kind === "hotspot" ? [{ kind: "hotspot" as const, to: rule.destination, label: rule.label, at }] : []),
  ];
}

/** Send one of a step's routes somewhere else. `undefined` returns it to its default. */
export function routedStep(step: BrowserCaptureStep, route: Pick<StepRoute, "kind" | "at">, to: string | null | undefined): Partial<BrowserCaptureStep> {
  switch (route.kind) {
    case "success": return { nextStepId: to ?? undefined, finishOnSuccess: to === null || undefined };
    case "retry": {
      const { otherwise: _otherwise, ...condition } = step.condition!;
      return { condition: to ? { ...condition, otherwise: to } : condition };
    }
    case "link": {
      const links = to ? step.links!.map((link, at) => at === route.at ? { ...link, stepId: to } : link) : step.links!.filter((_, at) => at !== route.at);
      return { links: links.length ? links : undefined };
    }
    case "hotspot": return to ? { rules: step.rules!.map((rule, at) => at === route.at && rule.kind === "hotspot" ? { ...rule, destination: to } : rule) } : {};
  }
}

export interface PathNode {
  step: BrowserCaptureStep;
  index: number;
  routes: StepRoute[];
  start: boolean;
  /** Practice can come here. */
  reachable: boolean;
  /** From here Practice can come to an end. */
  finishes: boolean;
  /** Its place in the drawing. A step Practice cannot reach has none. */
  row?: number;
  column?: number;
}

export interface PathIssue { stepId: string; message: string }
export interface PathMap { nodes: PathNode[]; rows: number; columns: number; issues: PathIssue[] }

/**
 * The paths of a lesson, laid out from its steps alone. The successful path
 * from the start runs down the first column; each other route opens a column
 * beside it, one row below the step it leaves.
 */
export function pathMap(capture: Pick<BrowserCapturePackage, "steps" | "manifest">): PathMap {
  const { steps } = capture;
  const active = new Map(steps.flatMap((step, index) => step.disabled ? [] : [[step.id, index] as const]));
  const nodes = steps.map((step, index): PathNode => ({ step, index, routes: stepRoutes(steps, index), start: false, reachable: false, finishes: false }));
  const nodeOf = (id: string | null | undefined) => id ? nodes[active.get(id) ?? -1] : undefined;
  const entry = nodes[entryStep(capture as BrowserCapturePackage)];

  const taken = new Set<string>();
  const placed: PathNode[] = [];
  function follow(from: PathNode | undefined, row: number, column: number) {
    for (let node = from; node && node.row === undefined; node = nodeOf(node.routes[0]!.to), row++) {
      while (taken.has(`${row}:${column}`)) column++;
      taken.add(`${row}:${column}`);
      Object.assign(node, { row, column, reachable: true });
      placed.push(node);
    }
  }
  if (entry) { entry.start = true; follow(entry, 0, 0); }
  // `placed` grows while branches of branches are found.
  for (const node of placed) for (const route of node.routes.slice(1)) follow(nodeOf(route.to), node.row! + 1, 1);

  const before = nodes.map((): PathNode[] => []);
  const ends: PathNode[] = [];
  for (const node of nodes) {
    if (node.step.disabled) continue;
    for (const route of node.routes) {
      if (route.to === null) ends.push(node);
      const to = nodeOf(route.to);
      if (to) before[to.index]!.push(node);
    }
  }
  while (ends.length) {
    const node = ends.pop()!;
    if (node.finishes) continue;
    node.finishes = true;
    ends.push(...before[node.index]!);
  }

  const issues: PathIssue[] = [];
  for (const { step, routes, reachable, finishes } of nodes) {
    if (step.disabled) continue;
    const report = (message: string) => issues.push({ stepId: step.id, message: `${step.title} ${message}` });
    if (!reachable) report("is unreachable in practice.");
    if (routes.some(route => route.to && !active.has(route.to))) report("points to an unavailable step.");
    else if (reachable && !finishes) report("never leads to the end of the lesson.");
    if (step.scene?.kind !== "question") continue;
    const labels = (step.scene.answers ?? []).map(answer => answer.label.trim());
    if (labels.length < 2) report("needs at least two answers.");
    if (labels.some(label => !label)) report("has an answer without text.");
    if (new Set(labels).size < labels.length) report("lists the same answer twice.");
  }
  return { nodes, issues, rows: Math.max(0, ...placed.map(node => node.row! + 1)), columns: Math.max(0, ...placed.map(node => node.column! + 1)) };
}
