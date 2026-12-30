"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactElement } from "react";
import { Check, CornerUpLeft, FileText, Flag, CircleHelp, MessageCircle, MousePointer2, TriangleAlert } from "lucide-react";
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

function edgePath(from: PathNode, to: PathNode): string {
  const x1 = left(from) + WIDTH / 2, y1 = top(from) + HEIGHT, x2 = left(to) + WIDTH / 2, y2 = top(to) - 6;
  if (from.column === to.column && to.row! > from.row! + 1) {
    // Pass beside the steps in between.
    const side = left(from) + WIDTH, bend = side + GAP_X - 10;
    return `M${side} ${y1 - HEIGHT / 2} C${bend} ${y1 - HEIGHT / 2} ${bend} ${y1} ${bend} ${y1 + 20} L${bend} ${y2 - 26} Q${bend} ${y2 - 8} ${x2 + 40} ${y2 - 8} Q${x2} ${y2 - 8} ${x2} ${y2}`;
  }
  const middle = y1 + (y2 - y1) / 2;
  return `M${x1} ${y1} C${x1} ${middle} ${x2} ${middle} ${x2} ${y2}`;
}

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
  const [drag, setDrag] = useState<{ from: PathNode; x: number; y: number; over?: string }>();
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => { selected.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" }); }, [selectedId]);

  const byId = new Map(map.nodes.map((node) => [node.step.id, node]));
  const drawn = map.nodes.filter((node) => node.row !== undefined);
  const loose = map.nodes.filter((node) => node.row === undefined);
  const forward = drawn.flatMap((from) => from.routes.flatMap((route) => {
    const to = route.to ? byId.get(route.to) : undefined;
    return to?.row !== undefined && !to.step.disabled && to.row > from.row! ? [{ from, to, route }] : [];
  }));
  const entering = new Map<string, Set<string>>();
  for (const { to, route } of forward) {
    const name = routeName(route);
    if (name) entering.set(to.step.id, (entering.get(to.step.id) ?? new Set()).add(name));
  }

  const point = (event: PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-path-step]")?.dataset.pathStep;
    return { x: event.clientX - box.left, y: event.clientY - box.top, ...(over ? { over } : {}) };
  };
  const tile = (node: PathNode) => {
    const { step, index } = node;
    const kind = kindOf(step);
    const issues = map.issues.filter((issue) => issue.stepId === step.id);
    const back = node.row === undefined ? [] : node.routes.flatMap((route) => {
      const to = route.to ? byId.get(route.to) : undefined;
      return to && to !== node && to.row !== undefined && to.row <= node.row! ? [to] : [];
    });
    const ends = node.reachable && node.routes.some((route) => route.to === null);
    return <button type="button" ref={step.id === selectedId ? selected : undefined} data-path-step={step.id} onClick={() => onSelect(step.id)} aria-current={step.id === selectedId ? "step" : undefined}
      className={`tk-capture-path-step${step.id === selectedId ? " is-selected" : ""}${step.disabled ? " is-disabled" : ""}${issues.length ? " has-issue" : ""}${drag?.over === step.id && drag.from !== node ? " is-drop" : ""}`}>
      <span className="tk-capture-path-kind">{kind.icon}{index + 1} · {kind.name}
        {node.start && <em>Start</em>}{step.disabled && <em>Hidden</em>}{issues.length > 0 && <TriangleAlert size={14} role="img" aria-label="Needs attention" />}</span>
      <strong>{step.title || "Untitled step"}</strong>
      <span className="tk-capture-path-ends">
        {[...new Set(back)].map((to) => <span key={to.step.id}><CornerUpLeft size={12} aria-hidden="true" />Back to {to.index + 1}</span>)}
        {ends && <span><Flag size={12} aria-hidden="true" />Finish</span>}
      </span>
      <span className="tk-capture-visually-hidden">{node.routes.flatMap((route) => {
        const to = route.to ? byId.get(route.to) : undefined;
        return to ? [`${routeName(route) ? `${routeName(route)} leads` : "Leads"} to step ${to.index + 1}.`] : [];
      }).join(" ")}</span>
    </button>;
  };

  return <div className="tk-capture-path-map" role="region" aria-label="Path map" tabIndex={-1}>
    <div className={`tk-capture-path-check${map.issues.length ? " has-issues" : ""}`}>
      {map.issues.length ? <><strong>{map.issues.length} {map.issues.length === 1 ? "path needs" : "paths need"} attention</strong>
        <ul>{map.issues.map((issue, index) => <li key={index}><button type="button" onClick={() => onSelect(issue.stepId)}>{issue.message}</button></li>)}</ul></>
        : <span><Check size={14} />Every step can be reached, and every path can finish.</span>}
    </div>
    <div ref={canvas} className="tk-capture-path-canvas" style={{ width: PAD * 2 + map.columns * (WIDTH + GAP_X), height: PAD * 2 + map.rows * (HEIGHT + GAP_Y) - GAP_Y }}>
      <svg aria-hidden="true" width="100%" height="100%">
        <defs><marker id="tk-capture-path-arrow" viewBox="0 0 8 8" refX="5" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8Z" /></marker></defs>
        {forward.map(({ from, to, route }, index) => <path key={index} className={`is-${route.kind}${from.step.id === selectedId ? " is-selected" : ""}`} d={edgePath(from, to)} markerEnd="url(#tk-capture-path-arrow)" />)}
        {drag && <path className="is-drag" d={`M${left(drag.from) + WIDTH / 2} ${top(drag.from) + HEIGHT} L${drag.x} ${drag.y}`} />}
      </svg>
      {[...entering].map(([id, names]) => <span key={id} aria-hidden="true" className="tk-capture-path-label" style={{ left: left(byId.get(id)!), top: top(byId.get(id)!) - 31, width: WIDTH }}><span>{[...names].join(" / ")}</span></span>)}
      <ol>{drawn.map((node) => <li key={node.step.id} style={{ left: left(node), top: top(node), width: WIDTH, height: HEIGHT }}>{tile(node)}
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
