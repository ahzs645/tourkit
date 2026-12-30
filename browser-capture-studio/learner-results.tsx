"use client";

import { useRef, useState, type ReactElement } from "react";
import { Upload } from "lucide-react";
import { parseCaptureResults, type CaptureResults, type CaptureRun } from "../browser-capture/results";
import type { BrowserCapturePackage } from "../browser-capture/types";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { CHECKBOX_ROW } from "../ui/control-styles";
import { CaptureDialog } from "./capture-dialog";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const runCount = (count: number): string => `${count} ${count === 1 ? "run" : "runs"}`;

/** Where results come from. The path map shows them. */
export function LearnerResults({ capture, results, added, onOffer, onAdd, onClear, onClose }: {
  capture: BrowserCapturePackage;
  results: CaptureResults;
  /** How many of the runs were added here, and can be removed here. */
  added: number;
  onOffer: (offer: boolean) => void;
  onAdd: (runs: CaptureRun[]) => Promise<void>;
  onClear: () => Promise<void>;
  onClose: () => void;
}): ReactElement {
  const files = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const attempt = async (work: () => Promise<string>) => {
    setMessage(""); setError("");
    try { setMessage(await work()); } catch (caught) { setError(caught instanceof Error ? caught.message : "The results could not be read."); }
  };
  const read = (chosen: File[]) => attempt(async () => {
    const runs: CaptureRun[] = [];
    for (const file of chosen) {
      if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name}: choose a results file under 20 MB.`);
      try { runs.push(...parseCaptureResults(await file.text())); }
      catch (caught) { throw new Error(`${file.name}: ${caught instanceof Error ? caught.message : "This file could not be read."}`); }
    }
    const own = runs.filter((run) => run.captureId === capture.id), others = runs.length - own.length;
    await onAdd(own);
    return `${runCount(own.length)} added.${others ? ` ${runCount(others)} left out: they are from another lesson.` : ""}`;
  });
  return <CaptureDialog title="Learner results" onClose={onClose}>
    <p>See on the path map which answers people choose and where they go. Results hold answers and the steps taken, with no names and nothing people typed.</p>
    <label className={CHECKBOX_ROW}><Checkbox checked={Boolean(capture.resultsFile)} onChange={(event) => onOffer(event.target.checked)} />Let learners save a results file when they finish</label>
    <p className="tk-capture-help">Export the lesson again after changing this. Learners send you the file, and you add it here. Files come only from people who finish. An app that shows the lesson can also report who stops, and where.</p>
    <input ref={files} type="file" accept=".json,application/json" multiple className="tk-capture-visually-hidden" aria-label="Results files" tabIndex={-1}
      onChange={(event) => { const chosen = [...event.currentTarget.files ?? []]; event.currentTarget.value = ""; if (chosen.length) void read(chosen); }} />
    <div className="tk-capture-inline-actions">
      <Button onClick={() => files.current?.click()} leftIcon={<Upload size={14} />}>Add results files…</Button>
      {added > 0 && <Button variant="ghost" onClick={() => void attempt(async () => { await onClear(); return "Added results removed."; })}>Remove added results</Button>}
    </div>
    <p>{results.runs ? `The path map shows ${runCount(results.runs)}.` : "No results yet."}
      {results.earlier > 0 && ` ${runCount(results.earlier)} used other steps or answers than the lesson has now, so some counts may not match.`}</p>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="tk-capture-error">{error}</p>}
  </CaptureDialog>;
}
