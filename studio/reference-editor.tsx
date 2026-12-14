"use client";
import type { ReactElement } from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { isTutorialReferenceLink, type TutorialStepReference } from "../core/schema";
import { referenceHeadings } from "../core/step-reference";

type Reference = TutorialStepReference;
type Decision = NonNullable<Reference["decision"]>;
type Row = Decision["columns"];
const updated = <T,>(items: T[], at: number, value: T) => items.map((item, i) => i === at ? value : item);
const without = <T,>(items: T[], at: number) => items.filter((_, i) => i !== at);

export function ReferenceEditor({ value = {}, onChange }: {
  value?: Reference; onChange: (reference?: Reference) => void;
}): ReactElement {
  const change = (patch: Partial<Reference>) => {
    const next = { ...value, ...patch };
    onChange(Object.values(next).some(item => Array.isArray(item) ? item.length : !!item) ? next : undefined);
  };
  const table = value.decision;
  const grid = (values: Row, prefix: string, save: (row: Row) => void) =>
    <div className="grid gap-1 sm:grid-cols-3">{values.map((v, i) =>
      <Input key={i} aria-label={`${prefix} column ${i + 1}`} value={v}
        maxLength={prefix === "Heading" || !i ? 160 : 1000} placeholder={table?.columns[i]}
        onChange={event => { const row: Row = [...values]; row[i] = event.target.value; save(row); }} />
    )}</div>;
  return <details className="space-y-2 rounded-md border border-slate-200 p-2 text-xs dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Decision table, help and related tutorials</summary>
    {table ? <>
      <Input aria-label="Table title" value={table.title} maxLength={160}
        onChange={e => change({ decision: { ...table, title: e.target.value } })} />
      {grid(table.columns, "Heading", columns => change({ decision: { ...table, columns } }))}
      {table.rows.map((row, i) => <div key={i}>
        {grid(row, `Option ${i + 1}`, v => change({ decision: { ...table, rows: updated(table.rows, i, v) } }))}
        <Button size="sm" variant="ghost" disabled={table.rows.length === 1}
          onClick={() => change({ decision: { ...table, rows: without(table.rows, i) } })}>Remove row {i + 1}</Button>
      </div>)}
      <Button size="sm" variant="ghost" disabled={table.rows.length >= 30}
        onClick={() => change({ decision: { ...table, rows: [...table.rows, ["", "", ""]] } })}>Add option</Button>
      <Button size="sm" variant="ghost" onClick={() => change({ decision: undefined })}>Remove table</Button>
    </> : <Button size="sm" variant="ghost" onClick={() => change({ decision: {
      title: "Which option should I choose?", columns: ["Option", "Effect", "What to verify"], rows: [["", "", ""]],
    } })}>Add decision table</Button>}
    {(["faq", "troubleshooting"] as const).map(key => {
      const list = value[key] ?? [];
      return <fieldset className="space-y-1" key={key}><legend>{referenceHeadings[key]}</legend>
        {list.map((entry, i) => <div key={i}>
          <Input aria-label={`${key} question ${i + 1}`} value={entry.question} maxLength={160} placeholder={key === "faq" ? "Question" : "Problem"}
            onChange={e => change({ [key]: updated(list, i, { ...entry, question: e.target.value }) })} />
          <textarea aria-label={`${key} answer ${i + 1}`} className="w-full rounded border bg-transparent p-2" value={entry.answer}
            maxLength={1000} placeholder={key === "faq" ? "Answer" : "How to recover"}
            onChange={e => change({ [key]: updated(list, i, { ...entry, answer: e.target.value }) })} />
          <Button size="sm" variant="ghost" onClick={() => change({ [key]: without(list, i) })}>Remove entry {i + 1}</Button>
        </div>)}
        <Button size="sm" variant="ghost" disabled={list.length >= 20}
          onClick={() => change({ [key]: [...list, { question: "", answer: "" }] })}>{key === "faq" ? "Add FAQ" : "Add troubleshooting"}</Button>
      </fieldset>;
    })}
    <div>{referenceHeadings.related}</div>
    {value.related?.map(({ title, href }, i, list) => <div key={i}>
      <Input aria-label={`Link title ${i + 1}`} value={title} maxLength={160} placeholder="Lesson title"
        onChange={e => change({ related: updated(list, i, { href, title: e.target.value }) })} />
      <Input aria-label={`Link address ${i + 1}`} value={href} maxLength={2048} placeholder="/tutorial/… or https://…"
        onChange={e => change({ related: updated(list, i, { title, href: e.target.value }) })} />
      {href && !isTutorialReferenceLink(href) && <div role="alert">Use an HTTPS URL or a site path.</div>}
      <Button size="sm" variant="ghost" onClick={() => change({ related: without(list, i) })}>Remove link {i + 1}</Button>
    </div>)}
    <Button size="sm" variant="ghost" disabled={(value.related?.length ?? 0) >= 12}
      onClick={() => change({ related: [...(value.related ?? []), { title: "", href: "" }] })}>Add related tutorial</Button>
    <p>Complete each entry before exporting. For downloaded files, use an absolute HTTPS address.</p>
  </details>;
}
