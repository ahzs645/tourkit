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
  /** Steps it returns to: those that lead here themselves. */
  loops: string[];
}

export interface PathIssue { stepId: string; message: string }
export interface PathMap { nodes: PathNode[]; rows: number; columns: number; issues: PathIssue[] }

/** Lay reachable steps out below everything that leads to them, except where a route is a loop. */
function place(entry: PathNode, next: (node: PathNode) => PathNode[]): PathNode[] {
  // Depth first without recursion: a lesson can have thousands of steps in a row.
  const state = new Map<PathNode, "open" | "done">([[entry, "open"]]);
  const stack = [{ node: entry, routes: next(entry) }];
  const order: PathNode[] = [];
  while (stack.length) {
    const top = stack.at(-1)!;
    const to = top.routes.shift();
    if (!to) { state.set(top.node, "done"); order.unshift(stack.pop()!.node); continue; }
    if (state.get(to) === "open") { if (to !== top.node && !top.node.loops.includes(to.step.id)) top.node.loops.push(to.step.id); }
    else if (!state.has(to)) { state.set(to, "open"); stack.push({ node: to, routes: next(to) }); }
  }
  const onward = (node: PathNode) => next(node).filter(to => to !== node && !node.loops.includes(to.step.id));
  for (const node of order) {
    node.reachable = true;
    node.row ??= 0;
    for (const to of onward(node)) to.row = Math.max(to.row ?? 0, node.row + 1);
  }
  // Each run of successful steps keeps one column. The lesson's own run has the first to itself.
  const used: [number, number][][] = [[[0, Infinity]]];
  for (const first of order) {
    if (first.column !== undefined) continue;
    const run = [first];
    for (let node = first; ;) {
      const to = nextOnRun(node, onward);
      if (!to || to.column !== undefined || run.includes(to)) break;
      run.push(node = to);
    }
    const span: [number, number] = [first.row!, run.at(-1)!.row!];
    let column = first === entry ? 0 : 1;
    while (column && used[column]?.some(([from, to]) => from <= span[1] && to >= span[0])) column++;
    if (column) (used[column] ??= []).push(span);
    for (const node of run) node.column = column;
  }
  return order;
}

function nextOnRun(node: PathNode, onward: (node: PathNode) => PathNode[]): PathNode | undefined {
  const { to } = node.routes[0]!;
  return to ? onward(node).find(item => item.step.id === to) : undefined;
}

/**
 * The paths of a lesson, laid out from its steps alone. The successful path
 * from the start runs down the first column; each other run of steps has a
 * column beside it, and a step sits below every step that leads to it.
 */
export function pathMap(capture: Pick<BrowserCapturePackage, "steps" | "manifest">): PathMap {
  const { steps } = capture;
  const active = new Map(steps.flatMap((step, index) => step.disabled ? [] : [[step.id, index] as const]));
  const nodes = steps.map((step, index): PathNode => ({ step, index, routes: stepRoutes(steps, index), start: false, reachable: false, finishes: false, loops: [] }));
  const nodeOf = (id: string | null | undefined) => id ? nodes[active.get(id) ?? -1] : undefined;
  const entry = nodes[entryStep(capture as BrowserCapturePackage)];
  if (entry) entry.start = true;
  const placed = entry ? place(entry, node => node.routes.flatMap(route => nodeOf(route.to) ?? [])) : [];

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
  return { nodes, issues, rows: placed.reduce((most, node) => Math.max(most, node.row! + 1), 0), columns: placed.reduce((most, node) => Math.max(most, node.column! + 1), 0) };
}
