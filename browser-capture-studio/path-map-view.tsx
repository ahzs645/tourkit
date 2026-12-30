"use client";

import { createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import {
  Background, BaseEdge, Controls, EdgeLabelRenderer, getBezierPath, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useConnection, useReactFlow,
  type Edge, type EdgeProps, type Node, type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import "./path-map.css";
import { Check, CornerUpLeft, FileText, Flag, CircleHelp, MessageCircle, MousePointer2, Play, Plus, TriangleAlert, Users } from "lucide-react";
import { pathMap, type PathNode } from "../browser-capture/path-map";
import type { BrowserCapturePackage, BrowserCaptureStep } from "../browser-capture/types";
import type { CaptureResults, CaptureStepResults } from "../browser-capture/results";
import { Button } from "../ui/button";
import { runCount } from "./learner-results";
import { layoutKey, layoutPaths, linePath, neighbour, routeName, squarePath, STEP_HEIGHT, STEP_WIDTH, type PathLine } from "./path-map-layout";

const KINDS = {
  reading: { name: "Text", icon: <FileText size={13} /> },
  question: { name: "Question", icon: <CircleHelp size={13} /> },
  feedback: { name: "Feedback", icon: <MessageCircle size={13} /> },
  recorded: { name: "Recorded", icon: <MousePointer2 size={13} /> },
};
const kindOf = (step: BrowserCaptureStep) => step.scene?.kind ?? "recorded";
const count = (number: number, name: string) => `${number} ${name}${number === 1 ? "" : name === "finish" ? "es" : "s"}`;

interface Shown {
  byId: ReadonlyMap<string, PathNode>;
  broken: ReadonlySet<string>;
  selectedId?: string;
  /** One step is in the tab order; arrow keys move between them. */
  tabStop?: string;
  /** The step an arrow key went to. It may only be drawn once it scrolls into view. */
  goTo?: string;
  arrived: () => void;
  /** Undefined until there are results to show. */
  results?: CaptureResults;
  onInsert: PathMapViewProps["onInsert"];
  onPreview: (id: string) => void;
}
const Shown = createContext<Shown | null>(null);

type StepNode = Node<Record<string, never>, "step">;
type LineEdge = Edge<{ line: PathLine; state: string }, "line">;

const StepTile = memo(function StepTile({ id }: NodeProps<StepNode>) {
  const { byId, broken, selectedId, tabStop, goTo, arrived, results, onPreview } = useContext(Shown)!;
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (goTo === id) { button.current!.focus({ preventScroll: true }); arrived(); } }, [goTo]);
  const node = byId.get(id);
  if (!node) return null;
  const { step, index } = node;
  const kind = KINDS[kindOf(step)];
  const seen = results?.steps.get(id);
  const ends = node.reachable && node.routes.some((route) => route.to === null);
  return <>
    <Handle type="target" position={Position.Top} isConnectable={!step.disabled} isConnectableStart={false} className="tk-capture-path-in" />
    <button ref={button} type="button" data-path-step={id} tabIndex={id === tabStop ? 0 : -1} aria-current={id === selectedId ? "step" : undefined}
      className={`tk-capture-path-step${id === selectedId ? " is-selected" : ""}${step.disabled ? " is-disabled" : ""}${broken.has(id) ? " has-issue" : ""}`}>
      <span className="tk-capture-path-top"><span className={`tk-capture-path-kind is-${kindOf(step)}`}>{kind.icon}{kind.name}</span>
        {broken.has(id) && <TriangleAlert size={14} role="img" aria-label="Needs attention" />}
        <span className="tk-capture-path-number">{node.start && <em>Start</em>}{step.disabled && <em>Hidden</em>}{index + 1}</span></span>
      <strong>{step.title || "Untitled step"}</strong>
      <span className="tk-capture-path-ends">
        {node.loops.map((to) => <span key={to} className="is-back"><CornerUpLeft size={12} aria-hidden="true" />Back to {byId.get(to)!.index + 1}</span>)}
        {ends && <span className="is-finish"><Flag size={12} aria-hidden="true" />Finish</span>}
        {seen && <span className="is-seen">
          {step.scored && seen.tried > 0 && <span title={`Right on the first try in ${seen.right} of ${runCount(seen.tried)}`}>{Math.round(seen.right / seen.tried * 100)}% first try</span>}
          <span title={`${runCount(seen.reached)} came here${seen.stopped ? `, and ${seen.stopped} stopped here` : ""}`}><Users size={12} role="img" aria-label="Runs that came here" />{seen.reached}</span>
        </span>}
      </span>
      <span className="tk-capture-visually-hidden">{node.routes.flatMap((route) => {
        const to = route.to ? byId.get(route.to) : undefined;
        return to ? [`${routeName(route) ? `${routeName(route)} leads` : "Leads"} to step ${to.index + 1}.`] : [];
      }).join(" ")}</span>
    </button>
    {!step.disabled && <button type="button" className="tk-capture-path-play nopan" tabIndex={id === tabStop ? 0 : -1} aria-label={`Preview from step ${index + 1}`} title="Preview from here"
      onClick={(event) => { event.stopPropagation(); onPreview(id); }}><Play size={11} /></button>}
    <Handle type="source" position={Position.Bottom} isConnectableEnd={false} className="tk-capture-path-out" title="Drag to the step that comes next" />
  </>;
});

function Line({ data, sourceX, sourceY, targetX, targetY }: EdgeProps<LineEdge>) {
  const { line, state } = data!;
  const { byId, tabStop, results, onInsert } = useContext(Shown)!;
  const went = results?.runs ? results.went(line.from, line.to) : undefined;
  // React Flow draws a line once more after its step was deleted or an edit undone.
  const from = byId.get(line.from), to = byId.get(line.to);
  if (!from || !to) return null;
  const path = !line.points.length ? getBezierPath({ sourceX, sourceY, sourcePosition: Position.Bottom, targetX, targetY, targetPosition: Position.Top })[0]
    : line.loop ? squarePath(line.points) : linePath(line.points);
  const tone = line.right ? " is-right" : line.loop || line.routes.some((route) => route.kind === "retry") ? " is-back" : "";
  return <>
    <BaseEdge path={path} markerEnd={`url(#tk-capture-path-${line.loop ? "back" : state ? "active" : "arrow"})`} interactionWidth={0}
      style={went === undefined ? undefined : { strokeWidth: 1.5 + 2.5 * went / results!.runs, opacity: went ? 1 : 0.4 }} />
    {line.labelAt && <EdgeLabelRenderer><div className="tk-capture-path-on-line" style={{ transform: `translate(-50%, -50%) translate(${line.labelAt.x}px, ${line.labelAt.y}px)` }}>
      {line.label && <span aria-hidden="true" title={`${line.label}${went === undefined ? "" : `: ${runCount(went)}`}`} className={`tk-capture-path-label${tone}`}>
        {line.right && <Check size={11} />}<span>{line.label}</span>{went !== undefined && <b>{went}</b>}</span>}
      {!line.loop && <button type="button" className="tk-capture-path-add nopan" aria-haspopup="menu" tabIndex={line.from === tabStop ? 0 : -1} title="Add a step here"
        aria-label={`Add a step between ${from.index + 1} and ${to.index + 1}`}
        onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); onInsert(line, { x: box.left, y: box.bottom + 4 }); }}><Plus size={11} /></button>}
    </div></EdgeLabelRenderer>}
  </>;
}

/** Room kept around the steps, and the smallest size at which their text can be read. */
const EDGE = 28;
const READABLE = 0.7;

const nodeTypes = { step: StepTile, note: () => <strong className="tk-capture-path-note">Not on a path</strong> };
const edgeTypes = { line: Line };
const LABELS = { "controls.ariaLabel": "Map size", "controls.zoomIn.ariaLabel": "Larger", "controls.zoomOut.ariaLabel": "Smaller", "controls.fitView.ariaLabel": "Fit", "minimap.ariaLabel": "Overview" };

/** Every path of the lesson. Selecting a step edits it; dragging from one step to another connects them. */
export function PathMapView(props: PathMapViewProps): ReactElement {
  return <ReactFlowProvider><Map {...props} /></ReactFlowProvider>;
}

export interface PathMapViewProps {
  capture: BrowserCapturePackage;
  selectedId?: string;
  onSelect: (id: string) => void;
  /** Without `to` the line was dropped on an empty spot. */
  onConnect: (from: string, to: string | undefined, at: { x: number; y: number }) => void;
  onInsert: (line: PathLine, at: { x: number; y: number }) => void;
  onPreview: (id: string) => void;
  results?: CaptureResults;
  onResults: () => void;
}

function Map({ capture, selectedId, onSelect, onConnect, onInsert, onPreview, results, onResults }: PathMapViewProps): ReactElement {
  const map = useMemo(() => pathMap(capture), [capture]);
  const key = layoutKey(map);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const layout = useMemo(() => layoutPaths(map), [key]);
  const flow = useReactFlow();
  const pane = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const [ready, setReady] = useState(false);
  const [goTo, setGoTo] = useState<string>();
  const connecting = useConnection((connection) => connection.inProgress);

  const nodes = useMemo(() => [
    ...[...layout.at].map(([id, position]): Node => ({ id, position, type: "step", width: STEP_WIDTH, height: STEP_HEIGHT, data: {} })),
    ...(layout.loose ? [{ id: "tourkit:loose", type: "note", position: layout.loose, width: STEP_WIDTH, height: 20, data: {}, connectable: false } satisfies Node] : []),
  ], [layout]);
  const edges = useMemo(() => layout.lines.map((line): LineEdge => {
    const state = line.from === selectedId ? "is-selected" : line.to === selectedId ? "is-entering" : "";
    const main = line.routes.some((route) => route.kind === "success");
    return { id: line.id, source: line.from, target: line.to, type: "line", data: { line, state }, className: `${line.loop ? "is-loop" : main ? "" : "is-side"} ${state}`, zIndex: state ? 1 : 0 };
  }), [layout, selectedId]);

  /** The author has not moved the map, so it keeps showing the whole lesson as paths change. */
  const whole = useRef(true);
  /** Moves the map only as far as a step needs. */
  const show = (id: string | undefined) => {
    const at = id ? layout.at.get(id) : undefined;
    if (!at || !pane.current) return;
    const { x, y, zoom } = flow.getViewport(), { clientWidth, clientHeight } = pane.current;
    const into = (start: number, size: number, room: number) => Math.max(Math.min(0, room - EDGE - start - size), EDGE - start);
    const right = into(at.x * zoom + x, STEP_WIDTH * zoom, clientWidth), down = into(at.y * zoom + y, STEP_HEIGHT * zoom, clientHeight);
    if (right || down) { whole.current = false; void flow.setViewport({ x: x + right, y: y + down, zoom }); }
  };
  const bounds = useMemo(() => {
    const places = [...layout.at.values()];
    const left = Math.min(...places.map(({ x }) => x)), top = Math.min(0, ...places.map(({ y }) => y));
    return { left, top, width: Math.max(...places.map(({ x }) => x)) + STEP_WIDTH - left, height: Math.max(...places.map(({ y }) => y)) + STEP_HEIGHT - top };
  }, [layout]);
  /** A short lesson is shown whole. A long one opens at a size that can be read. */
  const fit = (): boolean => {
    const { clientWidth, clientHeight } = pane.current!, { left, top, width, height } = bounds;
    const zoom = Math.min(1, (clientWidth - 2 * EDGE) / width, (clientHeight - 2 * EDGE) / height);
    if (zoom < READABLE) return false;
    void flow.setViewport({ x: clientWidth / 2 - (left + width / 2) * zoom, y: clientHeight / 2 - (top + height / 2) * zoom, zoom });
    return true;
  };
  const open = () => {
    if (!fit()) {
      const { clientWidth } = pane.current!, start = layout.at.get(map.nodes.find((node) => node.start)?.step.id ?? "") ?? { x: 0, y: 0 };
      const middle = bounds.width + 2 * EDGE <= clientWidth ? bounds.left + bounds.width / 2 : start.x + clientWidth / 2 - EDGE;
      whole.current = false;
      void flow.setViewport({ x: clientWidth / 2 - middle, y: EDGE - start.y, zoom: 1 });
    }
    setReady(true);
  };
  useEffect(() => { if (ready && !(whole.current && fit())) show(selectedId); }, [selectedId, ready, layout]);

  // The host makes new functions as someone types. The steps on the map should not all be drawn again for that.
  const act = useRef({ onInsert, onPreview });
  useLayoutEffect(() => { act.current = { onInsert, onPreview }; });
  const shown = useMemo((): Shown => ({
    byId: new globalThis.Map(map.nodes.map((node) => [node.step.id, node])),
    broken: new Set(map.issues.map((issue) => issue.stepId)),
    selectedId, goTo, arrived: () => setGoTo(undefined),
    onInsert: (line, at) => act.current.onInsert(line, at), onPreview: (id) => act.current.onPreview(id), ...(results?.runs ? { results } : {}),
    tabStop: selectedId && layout.at.has(selectedId) ? selectedId : layout.at.keys().next().value,
  }), [map, layout, selectedId, goTo, results]);

  /** The step with the highest value, if any has one. */
  const most = (value: (seen: CaptureStepResults, node: PathNode) => number) => {
    const ranked = map.nodes.map((node) => ({ node, value: value(results!.steps.get(node.step.id)!, node) })).sort((a, b) => b.value - a.value);
    return ranked[0] && ranked[0].value > 0 ? ranked[0].node : undefined;
  };
  const hardest = results?.runs ? most((seen, { step }) => step.scored && seen.tried ? 1 - seen.right / seen.tried : 0) : undefined;
  const stops = results?.runs ? most((seen) => seen.stopped) : undefined;

  const move = (event: KeyboardEvent) => {
    const from = (event.target as HTMLElement).closest<HTMLElement>("[data-path-step]")?.dataset.pathStep;
    const to = from && neighbour(layout, from, event.key);
    if (!to) return;
    event.preventDefault();
    show(to); setGoTo(to);
  };

  return <div className="tk-capture-path-map" role="region" aria-label="Path map">
    <div className={`tk-capture-path-check${map.issues.length ? " has-issues" : ""}`}>
      <span className="tk-capture-path-count">{count(map.nodes.length, "step")} · {count(map.nodes.filter((node) => kindOf(node.step) === "question").length, "question")} · {count(map.nodes.filter((node) => node.reachable && node.routes.some((route) => route.to === null)).length, "finish")}</span>
      {map.issues.length ? <><strong>{map.issues.length} {map.issues.length === 1 ? "path needs" : "paths need"} attention</strong>
        <ul>{map.issues.map((issue, index) => <li key={index}><button type="button" onClick={() => onSelect(issue.stepId)}>{issue.message}</button></li>)}</ul></>
        : <span><Check size={14} />Every step can be reached, and every path can finish.</span>}
    </div>
    <div className="tk-capture-path-results">
      {results?.runs ? <>
        <span>{runCount(results.runs)} · {results.finished} finished</span>
        {hardest && <button type="button" onClick={() => onSelect(hardest.step.id)}>Hardest: {hardest.step.title}</button>}
        {stops && <button type="button" onClick={() => onSelect(stops.step.id)}>Most stop at: {stops.step.title}</button>}
      </> : <span>See which answers people choose.</span>}
      <Button size="sm" variant="ghost" leftIcon={<Users size={14} />} onClick={onResults}>Learner results…</Button>
    </div>
    <div ref={pane} className={`tk-capture-path-canvas${connecting ? " is-connecting" : ""}`} onKeyDown={move}
      onPointerUpCapture={(event) => { pointer.current = { x: event.clientX, y: event.clientY }; }}>
      <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}><defs>{["arrow", "active", "back"].map((name) =>
        <marker key={name} id={`tk-capture-path-${name}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path className={`is-${name}`} d="M0 0L8 4L0 8Z" /></marker>)}</defs></svg>
      <Shown value={shown}>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onInit={open} onMoveStart={(event) => { if (event) whole.current = false; }} ariaLabelConfig={LABELS}
          onNodeClick={(_, node) => { if (node.type === "step") onSelect(node.id); }}
          isValidConnection={({ source, target }) => source !== target}
          onConnect={({ source, target }) => onConnect(source, target, pointer.current)} connectOnClick={false}
          onConnectEnd={(event, { fromNode, toNode }) => {
            const { clientX: x, clientY: y } = "changedTouches" in event ? event.changedTouches[0]! : event;
            const under = document.elementFromPoint(x, y);
            if (fromNode && !toNode && pane.current!.contains(under) && !under!.closest(".react-flow__node, .react-flow__panel")) onConnect(fromNode.id, undefined, { x, y });
          }}
          nodesDraggable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false} disableKeyboardA11y
          deleteKeyCode={null} selectionKeyCode={null} multiSelectionKeyCode={null} panActivationKeyCode={null}
          translateExtent={[[bounds.left - 2 * EDGE, bounds.top - 2 * EDGE], [bounds.left + bounds.width + 2 * EDGE, bounds.top + bounds.height + 2 * EDGE]]}
          onlyRenderVisibleElements={nodes.length > 200} panOnScroll zoomOnDoubleClick={false} minZoom={0.02} maxZoom={1.5} attributionPosition="top-right">
          <Background gap={20} size={1.5} />
          <Controls showInteractive={false} fitViewOptions={{ maxZoom: 1, padding: `${EDGE}px` }} onZoomIn={() => { whole.current = false; }} onZoomOut={() => { whole.current = false; }} onFitView={() => { whole.current = true; }} />
          {nodes.length > 12 && <MiniMap pannable zoomable nodeClassName={({ id }) => id === selectedId ? "is-selected" : shown.broken.has(id) ? "has-issue" : shown.byId.has(id) ? `is-${kindOf(shown.byId.get(id)!.step)}` : ""} />}
        </ReactFlow>
      </Shown>
    </div>
  </div>;
}
