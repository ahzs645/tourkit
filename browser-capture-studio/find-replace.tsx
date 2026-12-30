"use client";

import { useEffect, useRef, useState } from "react";
import { createBrowserCaptureReplay } from "../browser-capture/replay";
import type { BrowserCapturePackage, BrowserCaptureTextEdit } from "../browser-capture/types";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { CHECKBOX_ROW } from "../ui/control-styles";
import { Input } from "../ui/input";
import { Select } from "../ui/select";
import { CaptureDialog } from "./capture-dialog";
import { createStudioReplayer } from "./capture-engine";

const resultLimit = 500;
type Match = BrowserCaptureTextEdit & { before: string };

async function searchScreens(capture: BrowserCapturePackage, stepId: string | undefined, query: string, replacement: string,
  signal: AbortSignal, onProgress: (text: string) => void) {
  const root = document.createElement("div");
  root.className = "tk-capture-search-surface";
  root.style.width = `${capture.viewport.width}px`;
  root.inert = true;
  root.setAttribute("aria-hidden", "true");
  document.body.appendChild(root);
  const matches: Match[] = [];
  let replay: ReturnType<typeof createBrowserCaptureReplay> | undefined;
  const cancel = () => replay?.destroy();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    replay = createBrowserCaptureReplay({ root, capture, autoAdvance: false, createReplayer: createStudioReplayer });
    await replay.ready;
    const steps = capture.steps.map((step, index) => ({ step, index })).filter(({ step }) => !stepId || step.id === stepId);
    for (const [position, { index }] of steps.entries()) {
      signal.throwIfAborted();
      onProgress(`Checking step ${position + 1} of ${steps.length}…`);
      replay.seekStep(index);
      await replay.whenSettled();
      matches.push(...replay.findText(query, replacement, resultLimit + 1 - matches.length));
      if (matches.length > resultLimit) break;
    }
    signal.throwIfAborted();
    return matches;
  } finally {
    signal.removeEventListener("abort", cancel);
    replay?.destroy();
    root.remove();
  }
}

export function FindReplace({ capture, currentStepId, onClose, onApply }: {
  capture: BrowserCapturePackage;
  currentStepId: string;
  onClose: () => void;
  onApply: (source: BrowserCapturePackage, edits: BrowserCaptureTextEdit[]) => Promise<void>;
}) {
  const scan = useRef<AbortController>(null);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [scope, setScope] = useState("all");
  const [result, setResult] = useState<{ source: BrowserCapturePackage; matches: Match[] }>();
  const matches = result?.matches;
  const [excluded, setExcluded] = useState(() => new Set<number>());
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  useEffect(() => () => scan.current?.abort(), []);
  const clear = () => { setResult(undefined); setExcluded(new Set()); setError(""); };
  const search = async () => {
    clear();
    setBusy(true);
    setStatus("Preparing the captured interface…");
    const controller = new AbortController();
    scan.current = controller;
    try {
      const found = await searchScreens(capture, scope === "step" ? currentStepId : undefined, query, replacement, controller.signal, setStatus);
      setResult({ source: capture, matches: found });
    } catch (caught) {
      if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Could not search the recording.");
    } finally {
      if (!controller.signal.aborted) { setBusy(false); setStatus(""); }
    }
  };
  const chosen = matches?.filter((_, index) => !excluded.has(index)) ?? [];
  const titles = new Map(capture.steps.map((step, index) => [step.id, `${index + 1}. ${step.title}`]));
  const stale = !!result && result.source !== capture;
  const reviewing = Boolean(matches?.length && matches.length <= resultLimit);
  const apply = () => {
    if (!result || stale) return;
    setApplying(true); setError("");
    const edits = chosen.map(({ before: _before, ...edit }) => edit);
    void onApply(result.source, edits).catch((caught: unknown) => { setApplying(false); setError(caught instanceof Error ? caught.message : "The batch could not be saved."); });
  };
  return <CaptureDialog title="Find and replace" onClose={() => { if (!applying) onClose(); }}
    footer={reviewing && <Button variant="primary" disabled={!chosen.length || stale || applying} onClick={apply}>{applying ? "Applying…" : "Apply selected matches"}</Button>}>
    <form className="tk-capture-find" onSubmit={(event) => { event.preventDefault(); void search(); }}>
      <label className="tk-capture-field">Find text<Input value={query} required maxLength={4000} disabled={busy || applying}
        onChange={(event) => { setQuery(event.target.value); clear(); }} /></label>
      <label className="tk-capture-field">Replace with<Input value={replacement} maxLength={4000} disabled={busy || applying}
        onChange={(event) => { setReplacement(event.target.value); clear(); }} /></label>
      <label className="tk-capture-field">Search in<Select value={scope} disabled={busy || applying} onChange={(event) => { setScope(event.target.value); clear(); }}>
        <option value="all">All captured steps</option><option value="step">Selected step</option>
      </Select></label>
      <Button type="submit" disabled={busy || applying || !query || query === replacement}>Find matches</Button>
    </form>
    <p className="tk-capture-help">Matches visible interface text using exact capitalization.</p>
    {status && <p role="status">{status}</p>}
    {stale && <p role="alert" className="tk-capture-error">The editing draft changed. Find matches again before applying.</p>}
    {matches?.length === 0 && <p role="status">No matches in the selected scope.</p>}
    {matches && matches.length > resultLimit && <p role="alert" className="tk-capture-error">More than {resultLimit} matches. Narrow your search to review them.</p>}
    {matches && reviewing && <>
      <p role="status">{chosen.length} of {matches.length} matches selected</p>
      <ul className="tk-capture-match-list">{matches.map((match, index) => <li key={`${match.stepId}:${match.nodeId}`}>
        <label className={CHECKBOX_ROW}><Checkbox checked={!excluded.has(index)} disabled={applying || stale} onChange={(event) => {
          const checked = event.target.checked;
          setExcluded((previous) => {
            const next = new Set(previous);
            if (checked) next.delete(index); else next.add(index);
            return next;
          });
        }} /><strong>{titles.get(match.stepId)}</strong></label>
        <dl><div><dt>Before</dt><dd>{match.before}</dd></div><div><dt>After</dt><dd>{match.text || "(empty)"}</dd></div></dl>
      </li>)}</ul>
    </>}
    {error && <p role="alert" className="tk-capture-error">{error}</p>}
  </CaptureDialog>;
}
