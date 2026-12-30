import { Graph, layout } from "@dagrejs/dagre";
import type { PathMap, PathNode, StepRoute } from "../browser-capture/path-map";

export const STEP_WIDTH = 204;
export const STEP_HEIGHT = 94;
const LABEL = { width: 150, height: 20 };
const GAP = 54;
/** dagre works by recursion, and a longer lesson can exhaust the browser's stack. */
const MOST_ARRANGED = 1_000;

export interface Point { x: number; y: number }

/** Every route from one step to another: two answers that go the same way share a line. */
export interface PathLine {
  id: string;
  from: string;
  to: string;
  routes: StepRoute[];
  label: string;
  /** It leads back to a step that leads here, so it takes no part in the arrangement. */
  loop: boolean;
  points: Point[];
  labelAt?: Point;
}

export interface PathLayout {
  /** The top left corner of each step. */
  at: ReadonlyMap<string, Point>;
  lines: PathLine[];
  /** Where the steps that are not on a path begin. */
  loose?: Point;
}

export const routeName = (route: StepRoute): string => route.kind === "retry" ? "On error" : route.label ?? "";

/** What the arrangement depends on. Typing in a step's text leaves the map alone. */
export const layoutKey = ({ nodes }: PathMap): string => JSON.stringify(nodes.map((node) =>
  [node.step.id, node.reachable, node.loops, node.routes.map((route) => [route.to, route.kind, routeName(route)])]));

function linesOf(nodes: readonly PathNode[]): PathLine[] {
  const reachable = new Set(nodes.filter((node) => node.reachable).map((node) => node.step.id));
  const lines = new Map<string, PathLine>();
  for (const node of nodes) for (const route of node.reachable ? node.routes : []) {
    const from = node.step.id, to = route.to;
    if (!to || to === from || !reachable.has(to)) continue;
    const id = JSON.stringify([from, to]);
    const line = lines.get(id) ?? { id, from, to, routes: [], label: "", loop: node.loops.includes(to), points: [] };
    line.routes.push(route);
    line.label = [...new Set(line.routes.map(routeName).filter(Boolean))].join(" / ");
    lines.set(id, line);
  }
  return [...lines.values()];
}

/** dagre arranges the steps Practice can reach; the others wait in a column beside them. */
export function layoutPaths({ nodes }: PathMap): PathLayout {
  const lines = linesOf(nodes);
  const drawn = nodes.filter((node) => node.reachable);
  const at = new Map<string, Point>();
  let width = STEP_WIDTH;
  if (drawn.length > MOST_ARRANGED) drawn.forEach((node, index) => at.set(node.step.id, { x: 0, y: index * (STEP_HEIGHT + GAP) }));
  else {
    // Of dagre's alignments this one keeps the way through the lesson straight. It runs down
    // the right, so everything is mirrored: the lesson first, and its detours beside it.
    const graph = new Graph().setGraph({ rankdir: "TB", align: "UR", nodesep: 44, ranksep: GAP / 2, edgesep: 20 });
    for (const { step } of drawn) graph.setNode(step.id, { width: STEP_WIDTH, height: STEP_HEIGHT });
    for (const line of lines) if (!line.loop) graph.setEdge(line.from, line.to, { labelpos: "c", ...(line.label ? LABEL : { width: 0, height: 0 }) });
    if (drawn.length) layout(graph);
    width = (graph.graph() as { width?: number }).width ?? width;
    const mirrored = ({ x, y }: Point): Point => ({ x: width - x, y });
    for (const { step } of drawn) {
      const { x, y } = mirrored(graph.node(step.id) as Point);
      at.set(step.id, { x: x - STEP_WIDTH / 2, y: y - STEP_HEIGHT / 2 });
    }
    for (const line of lines) if (!line.loop) {
      const edge = graph.edge(line.from, line.to) as Point & { points: Point[] };
      // From the circle under a step to the middle of the next one, not to the nearest corner.
      const from = mirrored(graph.node(line.from) as Point), to = mirrored(graph.node(line.to) as Point);
      line.points = [{ x: from.x, y: from.y + STEP_HEIGHT / 2 }, ...edge.points.slice(1, -1).map(mirrored), { x: to.x, y: to.y - STEP_HEIGHT / 2 }];
      if (line.label) line.labelAt = mirrored(edge);
    }
  }
  const others = nodes.filter((node) => !node.reachable);
  const loose = others.length ? { x: drawn.length ? width + 90 : 0, y: 0 } : undefined;
  others.forEach((node, index) => at.set(node.step.id, { x: loose!.x, y: 34 + index * (STEP_HEIGHT + 24) }));
  return { at, lines, ...(loose ? { loose } : {}) };
}

/** A line through dagre's points with rounded corners, from the foot of one step to the head of the next. */
export function linePath(points: readonly Point[]): string {
  const [first, ...rest] = points;
  if (!first || !rest.length) return "";
  let path = `M${first.x} ${first.y}`;
  for (let index = 0; index < rest.length - 1; index++) {
    const corner = rest[index]!, next = rest[index + 1]!;
    path += ` Q${corner.x} ${corner.y} ${index === rest.length - 2 ? next.x : (corner.x + next.x) / 2} ${index === rest.length - 2 ? next.y : (corner.y + next.y) / 2}`;
  }
  return rest.length === 1 ? `${path} L${rest[0]!.x} ${rest[0]!.y}` : path;
}

/** The closest step in a direction, for the arrow keys. */
export function neighbour({ at, lines }: PathLayout, id: string, key: string): string | undefined {
  const here = at.get(id);
  if (!here) return undefined;
  const distance = (other: string) => { const point = at.get(other)!; return Math.abs(point.y - here.y) * 2 + Math.abs(point.x - here.x); };
  const near = (ids: string[]) => ids.sort((a, b) => distance(a) - distance(b))[0];
  if (key === "ArrowDown") {
    const onward = lines.filter((line) => line.from === id && !line.loop);
    return (onward.find((line) => line.routes.some((route) => route.kind === "success")) ?? onward[0])?.to ?? near([...at].flatMap(([other, point]) => point.x === here.x && point.y > here.y ? [other] : []));
  }
  if (key === "ArrowUp") return near(lines.filter((line) => line.to === id && !line.loop).map((line) => line.from)) ?? near([...at].flatMap(([other, point]) => point.x === here.x && point.y < here.y ? [other] : []));
  if (key === "ArrowLeft" || key === "ArrowRight") return near([...at].flatMap(([other, point]) => (key === "ArrowRight" ? point.x > here.x : point.x < here.x) ? [other] : []));
  return undefined;
}
