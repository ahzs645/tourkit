"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { Check, CornerUpLeft, FileText, Flag, CircleHelp, MessageCircle, Minus, MousePointer2, Plus, TriangleAlert } from "lucide-react";
import { pathMap, type PathNode, type StepRoute } from "../browser-capture/path-map";
import type { BrowserCapturePackage, BrowserCaptureStep } from "../browser-capture/types";

const WIDTH = 204;
const HEIGHT = 94;
const GAP_X = 44;
const GAP_Y = 54;
const PAD = 20;

const KINDS = {
  reading: { name: "Text", icon: <FileText size={13} /> },
  question: { name: "Question", icon: <CircleHelp size={13} /> },
  feedback: { name: "Feedback", icon: <MessageCircle size={13} /> },
  recorded: { name: "Recorded", icon: <MousePointer2 size={13} /> },
};
const kindOf = (step: BrowserCaptureStep) => KINDS[step.scene?.kind ?? "recorded"];
const left = (node: PathNode) => PAD + node.column! * (WIDTH + GAP_X);
const top = (node: PathNode) => PAD + node.row! * (HEIGHT + GAP_Y);

interface Edge { from: PathNode; to: PathNode; route: StepRoute; path: string; label: { x: number; y: number } }

/** Lines run down columns that are empty between their ends, and otherwise beside the steps, each in its own lane. */
function drawEdges(nodes: readonly PathNode[], links: readonly Pick<Edge, "from" | "to" | "route">[]): Edge[] {
  const cells = new Set(nodes.map((node) => `${node.row}:${node.column}`));
  const lanes = new Map<string, number>();
  const center = (node: PathNode) => left(node) + WIDTH / 2;
  return links.map(({ from, to, route }) => {
    const x1 = center(from), y1 = top(from) + HEIGHT, x2 = center(to), y2 = top(to) - 6;
    const bend = (x: number, y: number, toX: number, toY: number) => `C${x} ${(y + toY) / 2} ${toX} ${(y + toY) / 2} ${toX} ${toY}`;
    const under = y1 + GAP_Y - 6;
    const free = (column: number) => { for (let row = from.row! + 1; row < to.row!; row++) if (cells.has(`${row}:${column}`)) return false; return true; };
    const across = (x: number) => `M${x1} ${y1} ${bend(x1, y1, x, under)} L${x} ${y2 - GAP_Y + 6} ${bend(x, y2 - GAP_Y + 6, x2, y2)}`;
    let x = x2;
    if (to.row! > from.row! + 1 && !free(to.column!)) {
      if (free(from.column!)) x = x1;
      else {
        const key = `${from.column}`, lane = lanes.get(key) ?? 0;
        lanes.set(key, lane + 1);
        x = left(from) + WIDTH + 8 + (lane % 5) * 7;
      }
    }
    return { from, to, route, path: to.row === from.row! + 1 ? `M${x1} ${y1} ${bend(x1, y1, x2, y2)}` : across(x), label: { x, y: y1 + 11 } };
  });
}

/** A loop leaves from the side of its step and comes back in beside the arrow of the earlier one. */
function loopPath(from: PathNode, to: PathNode): string {
  const x1 = left(from), y1 = top(from) + HEIGHT / 2, x2 = left(to) + (to.column! < from.column! ? WIDTH : 0), y2 = top(to) + HEIGHT / 2;
  const out = Math.min(x1, x2 === left(to) ? x2 : x1) - 16;
  return `M${x1} ${y1} C${out} ${y1} ${x2 + (x2 > left(to) ? 24 : -16)} ${y2} ${x2 + (x2 > left(to) ? 6 : -6)} ${y2}`;
}

const ZOOMS = [0.4, 0.55, 0.7, 0.85, 1];

const routeName = (route: StepRoute) => route.kind === "retry" ? "On error" : route.label;

/** Every path of the lesson. Selecting a step edits it; dragging from one step to another connects them. */
export function PathMapView({ capture, selectedId, onSelect, onConnect }: {
  capture: BrowserCapturePackage;
  selectedId?: string;
  onSelect: (id: string) => void;
  onConnect: (from: string, to: string, at: { x: number; y: number }) => void;
}): ReactElement {
  const map = useMemo(() => pathMap(capture), [capture]);
  const canvas = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<{ from: PathNode; x: number; y: number; over?: string }>();
  const pointer = useRef({ clientX: 0, clientY: 0 });
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => { selected.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" }); }, [selectedId]);

  const byId = useMemo(() => new Map(map.nodes.map((node) => [node.step.id, node])), [map]);
  const drawn = useMemo(() => map.nodes.filter((node) => node.row !== undefined).sort((a, b) => a.row! - b.row! || a.column! - b.column!), [map]);
  const loose = map.nodes.filter((node) => node.row === undefined);
  const edges = useMemo(() => drawEdges(drawn, drawn.flatMap((from) => from.routes.flatMap((route) => {
    const to = route.to ? byId.get(route.to) : undefined;
    return to?.row !== undefined && to.row > from.row! && !from.loops.includes(to.step.id) ? [{ from, to, route }] : [];
  }))), [drawn, byId]);
  const labels = useMemo(() => {
    const at = new Map<string, { x: number; y: number; names: Map<number, Set<string>> }>();
    for (const { from, route, label } of edges) {
      const name = routeName(route);
      if (!name) continue;
      const key = `${label.x}:${label.y}`, entry = at.get(key) ?? { ...label, names: new Map<number, Set<string>>() };
      entry.names.set(from.index, (entry.names.get(from.index) ?? new Set()).add(name));
      at.set(key, entry);
    }
    // Where answers of two steps meet, each says which step it is from.
    return [...at.values()].map(({ x, y, names }) => ({ x, y, text: [...names].map(([index, set]) => `${names.size > 1 ? `${index + 1}: ` : ""}${[...set].join(" / ")}`).join(" · ") }));
  }, [edges]);
  // One step is in the tab order; arrow keys move between them.
  const tabStop = drawn.some((node) => node.step.id === selectedId) ? selectedId : drawn[0]?.step.id;
  const move = (event: KeyboardEvent) => {
    const node = byId.get((event.target as HTMLElement).closest<HTMLElement>("[data-path-step]")?.dataset.pathStep ?? "");
    if (!node || node.row === undefined || !event.key.startsWith("Arrow")) return;
    const near = (list: PathNode[]) => list.sort((a, b) => Math.abs(a.row! - node.row!) - Math.abs(b.row! - node.row!) || Math.abs(a.column! - node.column!) - Math.abs(b.column! - node.column!))[0];
    const to = event.key === "ArrowDown" ? edges.find((edge) => edge.from === node)?.to
      : event.key === "ArrowUp" ? near(edges.filter((edge) => edge.to === node).map((edge) => edge.from))
        : near(drawn.filter((item) => event.key === "ArrowRight" ? item.column! > node.column! : item.column! < node.column!));
    if (!to) return;
    event.preventDefault();
    canvas.current!.querySelector<HTMLElement>(`[data-path-step="${CSS.escape(to.step.id)}"]`)?.focus();
  };

  const point = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    pointer.current = { clientX, clientY };
    const box = canvas.current!.getBoundingClientRect();
    const over = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("[data-path-step]")?.dataset.pathStep;
    return { x: (clientX - box.left) / zoom, y: (clientY - box.top) / zoom, ...(over ? { over } : {}) };
  };
  // Holding a drag at an edge brings the steps beyond it into view.
  const dragging = drag?.from;
  useEffect(() => {
    if (!dragging) return;
    const timer = window.setInterval(() => {
      const box = pane.current!.getBoundingClientRect(), { clientX, clientY } = pointer.current;
      const pull = (at: number, start: number, end: number) => at < start + 40 ? -14 : at > end - 40 ? 14 : 0;
      const before = [pane.current!.scrollLeft, pane.current!.scrollTop];
      pane.current!.scrollBy(pull(clientX, box.left, box.right), pull(clientY, box.top, box.bottom));
      if (before[0] !== pane.current!.scrollLeft || before[1] !== pane.current!.scrollTop) setDrag({ from: dragging, ...point(pointer.current) });
    }, 30);
    return () => window.clearInterval(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging, zoom]);

  const width = PAD * 2 + map.columns * (WIDTH + GAP_X), height = PAD * 2 + map.rows * (HEIGHT + GAP_Y) - GAP_Y;
  const fit = () => {
    const room = Math.min((pane.current!.clientWidth - 8) / width, (pane.current!.clientHeight - 60) / height);
    setZoom([...ZOOMS].reverse().find((step) => step <= room) ?? ZOOMS[0]!);
  };
  const tile = (node: PathNode) => {
    const { step, index } = node;
    const kind = kindOf(step);
    const issues = map.issues.filter((issue) => issue.stepId === step.id);
    const back = node.loops.map((id) => byId.get(id)!);
    const ends = node.reachable && node.routes.some((route) => route.to === null);
    return <button type="button" ref={step.id === selectedId ? selected : undefined} data-path-step={step.id} tabIndex={node.row === undefined || step.id === tabStop ? 0 : -1} onClick={() => onSelect(step.id)} aria-current={step.id === selectedId ? "step" : undefined}
      className={`tk-capture-path-step${step.id === selectedId ? " is-selected" : ""}${step.disabled ? " is-disabled" : ""}${issues.length ? " has-issue" : ""}${drag?.over === step.id && drag.from !== node ? " is-drop" : ""}`}>
      <span className="tk-capture-path-kind">{kind.icon}{index + 1} · {kind.name}
        {node.start && <em>Start</em>}{step.disabled && <em>Hidden</em>}{issues.length > 0 && <TriangleAlert size={14} role="img" aria-label="Needs attention" />}</span>
      <strong>{step.title || "Untitled step"}</strong>
      <span className="tk-capture-path-ends">
        {back.map((to) => <span key={to.step.id}><CornerUpLeft size={12} aria-hidden="true" />Back to {to.index + 1}</span>)}
        {ends && <span><Flag size={12} aria-hidden="true" />Finish</span>}
      </span>
      <span className="tk-capture-visually-hidden">{node.routes.flatMap((route) => {
        const to = route.to ? byId.get(route.to) : undefined;
        return to ? [`${routeName(route) ? `${routeName(route)} leads` : "Leads"} to step ${to.index + 1}.`] : [];
      }).join(" ")}</span>
    </button>;
  };

  return <div ref={pane} className="tk-capture-path-map" role="region" aria-label="Path map" tabIndex={-1}>
    <div className={`tk-capture-path-check${map.issues.length ? " has-issues" : ""}`}>
      {map.issues.length ? <><strong>{map.issues.length} {map.issues.length === 1 ? "path needs" : "paths need"} attention</strong>
        <ul>{map.issues.map((issue, index) => <li key={index}><button type="button" onClick={() => onSelect(issue.stepId)}>{issue.message}</button></li>)}</ul></>
        : <span><Check size={14} />Every step can be reached, and every path can finish.</span>}
      {drawn.length > 5 && <div className="tk-capture-path-zoom" role="group" aria-label="Map size">
        <button type="button" onClick={fit}>Fit</button>
        <button type="button" aria-label="Smaller" disabled={zoom === ZOOMS[0]} onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom) - 1]!)}><Minus size={13} /></button>
        <span>{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Larger" disabled={zoom === 1} onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom) + 1]!)}><Plus size={13} /></button>
      </div>}
    </div>
    <div ref={canvas} className="tk-capture-path-canvas" style={{ width, height, zoom }}>
      <svg aria-hidden="true" width="100%" height="100%">
        <defs><marker id="tk-capture-path-arrow" viewBox="0 0 8 8" refX="5" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8Z" /></marker></defs>
        {edges.map(({ from, to, route, path }, index) => <path key={index} className={`is-${route.kind}${from.step.id === selectedId ? " is-selected" : to.step.id === selectedId ? " is-entering" : ""}`} d={path} markerEnd="url(#tk-capture-path-arrow)" />)}
        {drawn.flatMap((from) => from.loops.map((id) => from.step.id === selectedId || id === selectedId ? <path key={`${from.step.id} ${id}`} className="is-loop" d={loopPath(from, byId.get(id)!)} markerEnd="url(#tk-capture-path-arrow)" /> : null))}
        {drag && <path className="is-drag" d={`M${left(drag.from) + WIDTH / 2} ${top(drag.from) + HEIGHT} L${drag.x} ${drag.y}`} />}
      </svg>
      {labels.map(({ x, y, text }) => <span key={`${x}:${y}`} aria-hidden="true" title={text} className="tk-capture-path-label" style={{ left: x - WIDTH / 2, top: y, width: WIDTH }}><span>{text}</span></span>)}
      <ol onKeyDown={move}>{drawn.map((node) => <li key={node.step.id} style={{ left: left(node), top: top(node), width: WIDTH, height: HEIGHT }}>{tile(node)}
        <span className="tk-capture-path-handle" title="Drag to the step that comes next" aria-hidden="true"
          onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); setDrag({ from: node, ...point(event) }); }}
          onPointerMove={(event) => { if (drag) setDrag({ from: node, ...point(event) }); }}
          onPointerCancel={() => setDrag(undefined)}
          onPointerUp={(event) => {
            const { over } = point(event);
            setDrag(undefined);
            if (over && over !== node.step.id && !byId.get(over)?.step.disabled) onConnect(node.step.id, over, { x: event.clientX, y: event.clientY });
          }} /></li>)}</ol>
    </div>
    {loose.length > 0 && <div className="tk-capture-path-loose"><strong>Not on a path</strong><ol>{loose.map((node) => <li key={node.step.id} style={{ width: WIDTH, height: HEIGHT }}>{tile(node)}</li>)}</ol></div>}
  </div>;
}
