"use client";

import { useMemo, useRef, useState } from "react";
import { TriangleAlert, X } from "lucide-react";
import { captureLanguages, captureTexts } from "../browser-capture/translation";
import type { BrowserCapturePackage } from "../browser-capture/types";
import { languageName, parseTranslationCsv, placeholdersKept, reviewTranslation, textDirection, translationCsv, type TutorialStrings } from "../core/translation";
import { Button } from "../ui/button";
import { Select } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { CaptureDialog } from "./capture-dialog";
import { captureFileName, downloadCaptureFile } from "./model";
import { playerTranslation } from "./player-translations";
import { SegmentedControl } from "./segmented-control";

const LANGUAGES = ["ar", "bn", "zh-Hans", "zh-Hant", "cs", "da", "nl", "en", "en-CA", "en-GB", "fil", "fi", "fr", "fr-CA", "de", "el", "gu", "he", "hi", "hu", "id", "it", "ja", "ko", "ms", "no", "fa", "pl", "pt", "pt-BR", "pa", "ro", "ru", "sr", "sk", "es", "es-MX", "sw", "sv", "ta", "te", "th", "tr", "uk", "ur", "vi"];
const PAGE = 100;

/** The words of a lesson beside their translation, one language at a time. */
export function Translations({ capture, language, onLanguage, onChange, onPreview, onClose }: {
  capture: BrowserCapturePackage;
  /** The language shown, if it is one of the lesson's. */
  language?: string;
  onLanguage: (language: string) => void;
  /** Edits with the same group undo together. */
  onChange: (capture: BrowserCapturePackage, group?: string) => void;
  onPreview: () => void;
  onClose: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<"all" | "todo">("all");
  /** Rows stay put while they are translated, until the filter is chosen again. */
  const [todo, setTodo] = useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = useState(PAGE);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [original, ...others] = captureLanguages(capture);
  const current = others.includes(language ?? "") ? language! : others[0];
  const strings = capture.translations?.find((item) => item.language === current)?.strings;
  const texts = useMemo(() => captureTexts(capture), [capture]);
  const review = useMemo(() => reviewTranslation(texts, strings ?? {}), [texts, strings]);
  const number = useMemo(() => new Map(capture.steps.map((step, index) => [step.id, index + 1])), [capture.steps]);
  const where = (ids: readonly string[], text: string) => {
    const steps = ids.map((id) => number.get(id)!);
    return !steps.length ? text === capture.title ? "Lesson title" : "Player" : `Step ${steps.slice(0, 6).join(", ")}${steps.length > 6 ? ` and ${steps.length - 6} more` : ""}`;
  };
  const save = (next: TutorialStrings, group?: string) => onChange({ ...capture, updatedAt: new Date().toISOString(),
    translations: capture.translations!.map((item) => item.language === current ? { ...item, strings: next } : item) }, group);
  const write = (text: string, value: string) => {
    const { [text]: _old, ...rest } = strings!;
    save(value ? { ...rest, [text]: value } : rest, `translation:${current}:${text}`);
  };
  const show = (next: "all" | "todo", rows = review.rows) => { setFilter(next); setShown(PAGE); setTodo(new Set(rows.filter((row) => row.status !== "translated").map((row) => row.text))); };
  const open = (next: string) => { onLanguage(next); setFilter("all"); setShown(PAGE); setStatus(""); setError(""); };
  const add = (next: string) => {
    const needed = new Set(texts.map(({ text }) => text));
    const known = Object.fromEntries(Object.entries(playerTranslation(next)).filter(([text]) => needed.has(text)));
    onChange({ ...capture, updatedAt: new Date().toISOString(), translations: [...capture.translations ?? [], { language: next, strings: known }] });
    open(next);
  };
  const remove = () => {
    const translations = capture.translations!.filter((item) => item.language !== current);
    const { translations: _old, ...rest } = capture;
    onChange({ ...rest, updatedAt: new Date().toISOString(), ...(translations.length ? { translations } : {}) });
    setStatus(`${languageName(current!, "en")} removed. Undo brings it back.`);
  };
  const read = async (input?: File) => {
    if (!input) return;
    try {
      const found = parseTranslationCsv(await input.text());
      const known = new Set(texts.map(({ text }) => text));
      const used = Object.entries(found).filter(([text]) => known.has(text));
      if (!used.length) throw new Error("None of the originals in this file are in this lesson.");
      save({ ...strings, ...Object.fromEntries(used) });
      const left = Object.keys(found).length - used.length;
      setError(""); setStatus(`${used.length} translations imported.${left ? ` ${left} no longer match a text and were left out.` : ""}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "This file could not be read."); }
  };
  const done = review.rows.filter((row) => row.status === "translated").length;
  const rows = filter === "todo" ? review.rows.filter((row) => todo.has(row.text)) : review.rows;
  const choices = (skip: readonly string[]) => LANGUAGES.filter((tag) => !skip.includes(tag)).map((tag) => ({ tag, name: languageName(tag, "en") })).sort((a, b) => a.name.localeCompare(b.name))
    .map(({ tag, name }) => <option key={tag} value={tag}>{name}</option>);

  return <CaptureDialog title="Translations" description="Each text is translated once, wherever it appears. The recorded page stays in its own language." onClose={onClose} wide>
    <div className="tk-capture-translation-bar">
      <label className="tk-capture-field">Written in<Select size="sm" value={original} onChange={(event) => onChange({ ...capture, updatedAt: new Date().toISOString(), language: event.target.value })}>
        {!LANGUAGES.includes(original!) && <option value={original}>{languageName(original!, "en")}</option>}{choices(others)}</Select></label>
      {current && <label className="tk-capture-field">Translate into<Select size="sm" value={current} onChange={(event) => open(event.target.value)}>
        {others.map((tag) => <option key={tag} value={tag}>{languageName(tag, "en")}</option>)}</Select></label>}
      <label className="tk-capture-field">Add a language<Select size="sm" value="" onChange={(event) => { if (event.target.value) add(event.target.value); }}>
        <option value="">Choose…</option>{choices([original!, ...others])}</Select></label>
      {current && <div className="tk-capture-translation-actions">
        <Button size="sm" onClick={() => downloadCaptureFile(new Blob([translationCsv(review.rows, where)], { type: "text/csv;charset=utf-8" }), captureFileName(capture.title, `-${current}.csv`))}>Export CSV</Button>
        <Button size="sm" onClick={() => file.current?.click()}>Import CSV</Button>
        <input ref={file} type="file" accept=".csv,text/csv" className="tk-capture-visually-hidden" tabIndex={-1} aria-label="Import translations" onChange={(event) => { void read(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
        <Button size="sm" onClick={onPreview}>Preview</Button>
        <Button size="sm" variant="ghost" onClick={remove}>Remove language</Button>
      </div>}
    </div>
    {error && <p role="alert" className="tk-capture-translation-error">{error}</p>}
    <p role="status" className="tk-capture-help">{status}</p>
    {current ? <>
      <div className="tk-capture-translation-progress">
        <SegmentedControl label="Texts shown" value={filter} onChange={(next) => show(next)} options={[{ value: "all", label: `All ${review.rows.length}` }, { value: "todo", label: `To do ${review.rows.length - done}` }]} />
        <span>{done} of {review.rows.length} translated. Learners see the original where a translation is missing.</span>
      </div>
      <ul className="tk-capture-translation-rows">{rows.slice(0, shown).map((row) => <li key={row.text}>
        <div><p lang={original} dir={textDirection(original)}>{row.text}</p><span>{where(row.stepIds, row.text)}</span></div>
        <div>
          <Textarea size="sm" rows={Math.min(6, Math.ceil(row.text.length / 55) + row.text.split("\n").length - 1)} lang={current} dir={textDirection(current)} value={row.translation} maxLength={20_000}
            aria-label={`${languageName(current, "en")} for ${row.text.slice(0, 120)}`} onChange={(event) => write(row.text, event.target.value)} />
          {row.earlier && <p className="tk-capture-translation-note"><TriangleAlert size={13} aria-hidden="true" /><span>The original was edited. Before, “{row.earlier.text}” was “{row.earlier.translation}”.
            <button type="button" onClick={() => write(row.text, row.earlier!.translation)}>Use this translation</button></span></p>}
          {row.translation && !placeholdersKept(row.text, row.translation) && <p className="tk-capture-translation-note"><TriangleAlert size={13} aria-hidden="true" /><span>Keep every {"{name}"} from the original.</span></p>}
        </div>
      </li>)}</ul>
      {!rows.length && <p className="tk-capture-help">Everything is translated.</p>}
      {rows.length > shown && <Button size="sm" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} more</Button>}
      {review.unused.length > 0 && <p className="tk-capture-help">{review.unused.length} earlier {review.unused.length === 1 ? "translation is" : "translations are"} no longer used. <Button size="sm" variant="ghost" leftIcon={<X size={13} />} onClick={() => {
        const kept = new Set(review.rows.map((row) => row.text));
        save(Object.fromEntries(Object.entries(strings!).filter(([text]) => kept.has(text))));
      }}>Remove</Button></p>}
    </> : <p className="tk-capture-help">Add a language to begin. French, Spanish and German start with the player’s own buttons translated.</p>}
  </CaptureDialog>;
}
