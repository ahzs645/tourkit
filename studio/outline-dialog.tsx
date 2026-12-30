"use client";

import { useEffect, useMemo, useState } from "react";
import { fillOutline, outlineBlanks, parseOutline, type Outline } from "../shared/outline";
import { createTutorialStepSetStore, type TutorialStepSet, type TutorialStepSetStore } from "../shared/step-sets";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Modal } from "../ui/modal";
import { Select } from "../ui/select";
import { Textarea } from "../ui/textarea";

const EXAMPLE = `1. Open Users
2. Which role fits a new member?
   [x] Editor
   [ ] Administrator | Administrators can delete the site.
3. Invite the member
   Enter their address, then select Invite.`;

const FIELD = "grid gap-1 text-xs font-medium text-slate-700 dark:text-slate-300";
const defaultStore = createTutorialStepSetStore();

/** Turns a pasted procedure into steps. The same text can be saved and reused. */
export function OutlineDialog({ title, action, questions = false, currentText, store = defaultStore, className, onClose, onAdd }: {
  title: string;
  /** The word on the button before the number of steps. */
  action: string;
  /** Whether this kind of lesson can ask questions. */
  questions?: boolean;
  /** Written steps of the open lesson, offered as a starting text. */
  currentText?: string;
  store?: TutorialStepSetStore;
  className?: string;
  onClose: () => void;
  onAdd: (outline: Outline) => void;
}) {
  const [text, setText] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [sets, setSets] = useState<TutorialStepSet[]>([]);
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  // Browser storage is read after hydration, so server and client first render the same controls.
  useEffect(() => setSets(store.read()), [store]);
  const blanks = outlineBlanks(text);
  const outline = useMemo(() => parseOutline(fillOutline(text, values)), [text, values]);
  const asked = outline.steps.filter((step) => step.answers).length;
  const problems = asked && !questions ? ["Questions can be added in Capture Studio. Remove the answers to add these steps here."] : outline.problems;
  const save = (next: TutorialStepSet[], message: string) => {
    try { store.save(next); setSets(next); setStatus(message); setError(""); return true; }
    catch (cause) { setError(cause instanceof Error && !("issues" in cause) ? cause.message : "These steps could not be saved in this browser."); return false; }
  };
  const chosen = sets.find((set) => set.id === selected);
  const count = outline.steps.length;
  return <Modal open onClose={onClose} size="xl" dismissOnBackdrop={false} className={className}>
    <Modal.Header title={title} description="Paste a procedure or write one. Each list item becomes a step." />
    <Modal.Body className="space-y-3">
      {(sets.length > 0 || currentText) && <div className="flex flex-wrap items-end gap-2">
        {sets.length > 0 && <>
          <label className={`${FIELD} min-w-48 flex-1`}>Saved steps
            <Select size="sm" value={selected} onChange={(event) => {
              setSelected(event.target.value);
              const set = sets.find((item) => item.id === event.target.value);
              if (set) { setText(set.text); setStatus(""); }
            }}><option value="">Choose a saved set</option>{sets.map((set) => <option key={set.id} value={set.id}>{set.name}</option>)}</Select>
          </label>
          <Button size="sm" variant="ghost" disabled={!chosen} onClick={() => { if (save(sets.filter((set) => set !== chosen), `Deleted “${chosen!.name}”.`)) setSelected(""); }}>Delete set</Button>
        </>}
        {currentText && <Button size="sm" onClick={() => { setText(currentText); setSelected(""); setStatus(""); }}>Copy this lesson’s written steps</Button>}
      </div>}
      <div className="grid gap-3 md:grid-cols-2">
        <label className={`${FIELD} content-start`}>Steps
          <Textarea rows={13} value={text} placeholder={questions ? EXAMPLE : EXAMPLE.replace(/2\. Which[^]*site\.\n3/, "2")} onChange={(event) => { setText(event.target.value); setStatus(""); }} spellCheck />
        </label>
        <section aria-label="Preview" className="min-w-0 text-sm">
          <h3 className="mb-1 text-xs font-medium text-slate-700 dark:text-slate-300">{count ? `${count} ${count === 1 ? "step" : "steps"}${asked ? `, ${asked} ${asked === 1 ? "question" : "questions"}` : ""}` : "Preview"}</h3>
          <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-950">
            {outline.title && <p className="mb-2 font-semibold">{outline.title}</p>}
            {count ? <ol className="list-decimal space-y-2 pl-5">{outline.steps.map((step, index) => <li key={index}>
              <span className="font-medium">{step.title}</span>
              {step.instruction && <p className="whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">{step.instruction}</p>}
              {step.answers && <ul className="mt-1 text-xs text-slate-600 dark:text-slate-300">{step.answers.map((answer, at) => <li key={at}>{answer.right ? "✓ " : "✗ "}{answer.label}{answer.feedback && ` — ${answer.feedback}`}</li>)}</ul>}
            </li>)}</ol> : <p className="text-xs text-slate-500 dark:text-slate-400">
              {questions ? "Under a step, mark a right answer with [x] and wrong ones with [ ]. Text after a bar | explains a wrong answer." : "Indented lines stay with the step above them."} Write {"{{name}}"} for words to fill in each time.
            </p>}
          </div>
        </section>
      </div>
      {blanks.length > 0 && <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-1 text-xs font-medium text-slate-700 dark:text-slate-300">Fill in for this lesson</legend>
        {blanks.map((blank) => <label key={blank} className={FIELD}>{blank}<Input size="sm" maxLength={200} value={values[blank] ?? ""} onChange={(event) => setValues({ ...values, [blank]: event.target.value })} /></label>)}
      </fieldset>}
      <div className="flex flex-wrap items-end gap-2">
        <label className={`${FIELD} min-w-48`}>Save these steps as<Input size="sm" value={name} maxLength={100} placeholder="e.g. Sign in" onChange={(event) => setName(event.target.value)} /></label>
        <Button size="sm" disabled={!name.trim() || !count} onClick={() => {
          const same = sets.find((set) => set.name === name.trim());
          const set = { id: same?.id ?? crypto.randomUUID(), name: name.trim(), text };
          if (save(same ? sets.map((item) => item === same ? set : item) : [...sets, set], `${same ? "Updated" : "Saved"} “${set.name}” in this browser.`)) { setSelected(set.id); setName(""); }
        }}>Save set</Button>
        <span role="status" className="text-xs text-slate-600 dark:text-slate-300">{status}</span>
      </div>
      {(error || problems.length > 0) && <div role="alert" className="text-xs text-red-700 dark:text-red-300">{[...error ? [error] : [], ...problems].map((problem) => <p key={problem}>{problem}</p>)}</div>}
    </Modal.Body>
    <Modal.Footer><Button onClick={onClose}>Cancel</Button>
      <Button variant="primary" disabled={!count || problems.length > 0} onClick={() => onAdd(outline)}>{count ? `${action} ${count} ${count === 1 ? "step" : "steps"}` : action}</Button></Modal.Footer>
  </Modal>;
}
