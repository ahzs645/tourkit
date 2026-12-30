"use client";

import { useId, type ReactElement } from "react";
import { Plus, X } from "lucide-react";
import { routedStep, stepRoutes, type StepRoute } from "../browser-capture/path-map";
import type { CaptureStepResults } from "../browser-capture/results";
import { answerFields, newAnswer, questionAnswers, type QuestionAnswer, type RoutePlace } from "../browser-capture/scene";
import type { BrowserCapturePackage, BrowserCaptureStep } from "../browser-capture/types";
import { MAX_ANSWERS } from "../shared/outline";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";
import { Input } from "../ui/input";
import { Select } from "../ui/select";
import { runCount } from "./learner-results";

const FINISH = "#finish";
const NEW_FEEDBACK = "#feedback";

/** One way out of a step, and the edit that sends it elsewhere. */
export interface StepConnection {
  key: string;
  label: string;
  /** As in `StepRoute`, but undefined also stands for "go on to the next step". */
  to: string | null | undefined;
  /** What an unnamed destination means here. Without one, a destination is required. */
  fallback?: string;
  mayFinish: boolean;
  patch: (to: string | null | undefined) => Partial<BrowserCaptureStep>;
}

export function stepConnections(steps: readonly BrowserCaptureStep[], step: BrowserCaptureStep): StepConnection[] {
  const routes = stepRoutes(steps, steps.indexOf(step));
  const success: StepConnection = { key: "success", label: "On success", to: routes[0]!.implicit ? undefined : routes[0]!.to, fallback: "Next included step", mayFinish: true, patch: (to) => routedStep(step, routes[0]!, to) };
  if (step.scene?.kind === "question") {
    const answers = questionAnswers(step);
    return answers.map((answer) => answer.right ? { ...success, key: String(answer.nodeId), label: answer.label } : {
      key: String(answer.nodeId), label: answer.label, to: answer.to, fallback: "Try again", mayFinish: false,
      patch: (to) => answerFields(answers.map((item) => item === answer ? { ...item, to: to ?? undefined } : item), step.scene!, step.sourceDocumentId),
    });
  }
  return [success, ...routes.slice(1).map((route): StepConnection => ({
    key: `${route.kind}-${route.at}`, label: route.kind === "retry" ? "On error" : route.label || "Linked control", to: route.to, mayFinish: false,
    ...(route.kind === "retry" ? { fallback: "Stay and retry" } : {}), patch: (to) => routedStep(step, route, to),
  }))];
}

/** Where new steps go when they are put on a line of the map. */
export function linePlace(from: string, to: string, routes: readonly StepRoute[]): RoutePlace {
  return { from, to, main: routes.some((route) => route.kind === "success"), connect: (step, id) =>
    routes.reduce<BrowserCaptureStep>((edited, route) => ({ ...edited, ...routedStep(edited, route, id) }), step) };
}

/** The same for one way out of a step. A new step goes on to where that way led. */
export function connectionPlace(steps: readonly BrowserCaptureStep[], step: BrowserCaptureStep, connection: StepConnection): RoutePlace {
  const main = connection.mayFinish, on = stepRoutes(steps, steps.indexOf(step))[0]!.to ?? null;
  // "Try again" means coming back, except in a question that only chooses a path.
  const unnamed = main || (step.scene?.kind === "question" && !step.scored) ? on : step.id;
  return { from: step.id, to: connection.to === undefined ? unnamed : connection.to, main, connect: (_step, id) => connection.patch(id) };
}

/** An answer that does not exist yet, as a way out of its question. */
export function newAnswerConnection(step: BrowserCaptureStep): StepConnection | undefined {
  const answers = questionAnswers(step);
  if (step.scene?.kind !== "question" || answers.length >= MAX_ANSWERS) return undefined;
  const added = newAnswer(answers, `Answer ${answers.length + 1}`);
  return { key: "new", label: "New answer", to: undefined, mayFinish: false, patch: (to) => answerFields([...answers, { ...added, to: to ?? undefined }], step.scene!, step.sourceDocumentId) };
}

function Destination({ connection, step, steps, label, onChange, onNewFeedback }: {
  connection: StepConnection;
  step: BrowserCaptureStep;
  steps: readonly BrowserCaptureStep[];
  label: string;
  onChange: (patch: Partial<BrowserCaptureStep>) => void;
  onNewFeedback?: () => void;
}) {
  return <Select size="sm" aria-label={label} value={connection.to === null ? FINISH : connection.to ?? ""} onChange={(event) => {
    const { value } = event.target;
    if (value === NEW_FEEDBACK) onNewFeedback?.();
    else onChange(connection.patch(value === FINISH ? null : value || undefined));
  }}>
    {connection.fallback && <option value="">{connection.fallback}</option>}
    {connection.mayFinish && <option value={FINISH}>Finish this path</option>}
    {onNewFeedback && <option value={NEW_FEEDBACK}>New feedback step…</option>}
    {steps.map((item, index) => item === step ? null : <option key={item.id} value={item.id} disabled={item.disabled}>{index + 1}. {item.title}</option>)}
  </Select>;
}

/** Where the learner goes from this step, and for a question, its answers. */
export function StepRoutes({ capture, step, patch, results, onNewFeedback }: {
  capture: BrowserCapturePackage;
  step: BrowserCaptureStep;
  patch: (changes: Partial<BrowserCaptureStep>, group?: string) => void;
  /** Shown beside the answers, once somebody has come to this step. */
  results?: CaptureStepResults;
  onNewFeedback: (answer: QuestionAnswer) => void;
}): ReactElement {
  const name = useId();
  const connections = stepConnections(capture.steps, step);
  if (step.scene?.kind !== "question") return <div className="tk-capture-inspector-section">
    <div className="tk-capture-section-title">Where this step goes</div>
    {connections.map((connection) => <div key={connection.key} className="tk-capture-field"><span>{connection.label}</span>
      <Destination connection={connection} step={step} steps={capture.steps} label={connection.label} onChange={patch} /></div>)}
  </div>;

  const answers = questionAnswers(step);
  const save = (next: QuestionAnswer[], group?: string) => patch(answerFields(next, step.scene!, step.sourceDocumentId), group);
  return <div className="tk-capture-inspector-section">
    <div className="tk-capture-section-title">Answers</div>
    <p className="tk-capture-help">Mark the right answer, then choose where each one goes.</p>
    <ul className="tk-capture-answers">{answers.map((answer, index) => <li key={answer.nodeId}>
      <input type="radio" name={name} checked={answer.right} aria-label={`Answer ${index + 1} is right`} onChange={() => save(answers.map((item) => {
        const { to: _to, ...rest } = item;
        return item === answer ? { ...rest, right: true } : { ...item, right: false };
      }))} />
      <Input size="sm" aria-label={`Answer ${index + 1}`} value={answer.label} maxLength={200} onChange={(event) => save(answers.map((item) => item === answer ? { ...item, label: event.target.value } : item), `answer-${answer.nodeId}`)} />
      <IconButton aria-label={`Remove answer ${index + 1}`} title={answer.right ? "Mark another answer right before removing this one" : "Remove answer"} icon={<X size={14} />} disabled={answer.right || answers.length <= 2} onClick={() => save(answers.filter((item) => item !== answer))} />
      <Destination connection={connections[index]!} step={step} steps={capture.steps} label={`Answer ${index + 1} goes to`} onChange={patch} onNewFeedback={answer.right ? undefined : () => onNewFeedback(answer)} />
      {results && results.reached > 0 && <p className="tk-capture-help">Chosen in {results.answers.get(answer.nodeId) ?? 0} of {runCount(results.reached)}</p>}
    </li>)}</ul>
    <Button size="sm" disabled={answers.length >= MAX_ANSWERS} leftIcon={<Plus size={14} />} onClick={() => save([...answers, newAnswer(answers, `Answer ${answers.length + 1}`)])}>Add answer</Button>
  </div>;
}
