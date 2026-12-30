import type { TutorialManifest, TutorialSetup, TutorialStep, TutorialStepReference } from "./schema";

/**
 * Translations are keyed by the original text, not by step. A sentence used in
 * many steps is translated once, and editing the original leaves it
 * untranslated instead of showing a translation of the old text.
 */
export type TutorialStrings = Readonly<Record<string, string>>;

export interface TutorialTranslation {
  /** BCP 47 tag, for example "fr" or "pt-BR". */
  language: string;
  strings: TutorialStrings;
}

/** One learner-facing text and the steps it appears in. */
export interface TutorialText { text: string; stepIds: string[] }

/** Receives each learner-facing text and returns what to show for it. */
export type TutorialTextMapper = (text: string, stepId?: string) => string;

export const LANGUAGE_TAG = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i;

const RTL = new Set(["ar", "ckb", "dv", "fa", "he", "ps", "sd", "ug", "ur", "yi"]);
export const textDirection = (language: string | undefined): "ltr" | "rtl" => RTL.has(language?.toLowerCase().split("-")[0] ?? "") ? "rtl" : "ltr";

/** The name of a language in that language, or its tag. */
export function languageName(language: string, shownIn = language): string {
  try { return new Intl.DisplayNames([shownIn], { type: "language" }).of(language) ?? language; } catch { return language; }
}

/** The first wanted language that is available, by exact tag and then by language alone. */
export function matchLanguage(available: readonly string[], wanted: readonly string[]): string | undefined {
  const primary = (tag: string) => tag.toLowerCase().split("-")[0];
  for (const tag of wanted) {
    const match = available.find((item) => item.toLowerCase() === tag.toLowerCase()) ?? available.find((item) => primary(item) === primary(tag));
    if (match) return match;
  }
  return undefined;
}

/** Text without a translation stays as it was written. */
export const translateWith = (strings: TutorialStrings): ((text: string) => string) => (text) => Object.hasOwn(strings, text) ? strings[text] || text : text;

/** Change these fields where they hold text. */
export function mapFields<T extends object>(value: T, keys: readonly (keyof T)[], change: (text: string) => string): T {
  let next = value;
  for (const key of keys) {
    const text = value[key];
    if (typeof text !== "string" || !text.trim()) continue;
    const changed = change(text);
    if (changed !== text) next = { ...next, [key]: changed };
  }
  return next;
}

function mapSetup(setup: TutorialSetup, change: (text: string) => string): TutorialSetup {
  return {
    ...mapFields(setup, ["goal", "startingScreen"], change),
    audience: setup.audience.map(change), access: setup.access.map(change), limitations: setup.limitations.map(change),
    ...(setup.guidance ? { guidance: {
      ...mapFields(setup.guidance, ["answer", "why"], change), route: setup.guidance.route.map(change),
      roles: setup.guidance.roles.map((role) => mapFields(role, ["role", "example"], change)),
    } } : {}),
  };
}

function mapReference(reference: TutorialStepReference, change: (text: string) => string): TutorialStepReference {
  const row = (cells: readonly [string, string, string]): [string, string, string] => [change(cells[0]), change(cells[1]), change(cells[2])];
  const { decision, faq, troubleshooting, related } = reference;
  return {
    ...reference,
    ...(decision ? { decision: { title: change(decision.title), columns: row(decision.columns), rows: decision.rows.map(row) } } : {}),
    ...(faq ? { faq: faq.map((item) => mapFields(item, ["question", "answer"], change)) } : {}),
    ...(troubleshooting ? { troubleshooting: troubleshooting.map((item) => mapFields(item, ["question", "answer"], change)) } : {}),
    ...(related ? { related: related.map((item) => mapFields(item, ["title"], change)) } : {}),
  };
}

function mapStep(step: TutorialStep, change: (text: string) => string): TutorialStep {
  return {
    ...mapFields(step, ["title"], change),
    overlay: mapFields(step.overlay, ["title", "body"], change),
    ...(step.check ? { check: mapFields(step.check, ["description"], change) } : {}),
    ...(step.context ? { context: mapFields(step.context, ["label"], change) } : {}),
    ...(step.highlights ? { highlights: step.highlights.map((item) => mapFields(item, ["label"], change)) } : {}),
    ...(step.reference ? { reference: mapReference(step.reference, change) } : {}),
    ...(step.screenshot ? { screenshot: mapFields(step.screenshot, ["alt", "caption"], change) } : {}),
  };
}

/** The same lesson with every learner-facing text passed through `change`. IDs, actions and checks stay, so saved progress does too. */
export function mapTutorialText(manifest: TutorialManifest, change: TutorialTextMapper): TutorialManifest {
  const text = (value: string) => change(value);
  return {
    ...mapFields(manifest, ["title", "description"], text),
    ...(manifest.setup ? { setup: mapSetup(manifest.setup, text) } : {}),
    chapters: manifest.chapters.map((chapter) => ({
      ...mapFields(chapter, ["title", "description"], text),
      steps: chapter.steps.map((step) => mapStep(step, (value) => change(value, step.id))),
    })),
  };
}

/** Collects what a mapper is given: each text once, in lesson order. */
export function collectTexts(map: (change: TutorialTextMapper) => unknown): TutorialText[] {
  const found = new Map<string, Set<string>>();
  map((text, stepId) => {
    const steps = found.get(text) ?? new Set();
    if (stepId) steps.add(stepId);
    found.set(text, steps);
    return text;
  });
  return [...found].map(([text, steps]) => ({ text, stepIds: [...steps] }));
}

/** Every learner-facing text of a lesson, once each. */
export const tutorialTexts = (manifest: TutorialManifest): TutorialText[] => collectTexts((change) => mapTutorialText(manifest, change));

/** The lesson in another language, ready for `TutorialPlayer`. Text without a translation stays as written. */
export const translateTutorial = (manifest: TutorialManifest, strings: TutorialStrings): TutorialManifest => mapTutorialText(manifest, translateWith(strings));

/** `{name}` and `{{name}}` must be kept, or a value has nowhere to go. */
export function placeholdersKept(source: string, translation: string): boolean {
  const names = (text: string) => [...text.matchAll(/\{\{?\s*(\w+)\s*\}?\}/g)].map((match) => match[1]).sort().join();
  return names(source) === names(translation);
}

export interface TranslationRow extends TutorialText {
  translation: string;
  /** `changed`: the original was edited after it had been translated. */
  status: "translated" | "missing" | "changed";
  /** The closest translation the lesson no longer uses. */
  earlier?: { text: string; translation: string };
}

export interface TranslationReview { rows: TranslationRow[]; /** Translated texts the lesson no longer contains. */ unused: string[] }

/** Above this, a text is taken for an edited version of another. */
const ALIKE = 0.55;
const MAX_CANDIDATES = 200;
const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
/** Dice coefficient: 1 for the same words, 0 for none in common. */
function likeness(left: ReadonlySet<string>, right: ReadonlySet<string>): number {
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return left.size + right.size ? 2 * shared / (left.size + right.size) : 0;
}

/** What is translated, what is missing, and what was edited since it was translated. */
export function reviewTranslation(texts: readonly TutorialText[], strings: TutorialStrings): TranslationReview {
  const used = new Set(texts.map(({ text }) => text));
  const unused = Object.keys(strings).filter((text) => strings[text] && !used.has(text));
  const old = unused.map((text) => ({ text, words: words(text) }));
  const byWord = new Map<string, number[]>();
  old.forEach((item, index) => { for (const word of item.words) { const list = byWord.get(word); if (list) list.push(index); else byWord.set(word, [index]); } });
  const earlier = (text: string) => {
    const own = words(text);
    // Rarest words first, and only so many candidates, so a large catalogue is not compared in full.
    const candidates = new Set<number>();
    for (const word of [...own].sort((a, b) => (byWord.get(a)?.length ?? 0) - (byWord.get(b)?.length ?? 0))) {
      for (const index of byWord.get(word) ?? []) { if (candidates.size === MAX_CANDIDATES) break; candidates.add(index); }
    }
    let best: { text: string; score: number } | undefined;
    for (const index of candidates) {
      const score = likeness(own, old[index]!.words);
      if (score >= ALIKE && score > (best?.score ?? 0)) best = { text: old[index]!.text, score };
    }
    return best && { text: best.text, translation: strings[best.text]! };
  };
  return {
    unused,
    rows: texts.map(({ text, stepIds }): TranslationRow => {
      const translation = Object.hasOwn(strings, text) ? strings[text]! : "";
      const previous = translation ? undefined : earlier(text);
      return { text, stepIds, translation, status: translation ? "translated" : previous ? "changed" : "missing", ...(previous ? { earlier: previous } : {}) };
    }),
  };
}

const COLUMNS = ["Original", "Translation", "Where", "Earlier original", "Earlier translation"];
/** A spreadsheet would read these as a formula, so they are written with an apostrophe in front. */
const FORMULA = /^'*[=+\-@\t\r]/;

const cell = (value: string) => {
  const text = FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** A spreadsheet for a translator. `where` says which steps show a text. */
export function translationCsv(rows: readonly TranslationRow[], where: (stepIds: readonly string[], text: string) => string = (ids) => ids.join(" ")): string {
  const lines = rows.map((row) => [row.text, row.translation, where(row.stepIds, row.text), row.earlier?.text ?? "", row.earlier?.translation ?? ""]);
  // The byte order mark makes Excel read the file as UTF-8.
  return `\uFEFF${[COLUMNS, ...lines].map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
}

function csvLines(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  // Excel separates with semicolons where the comma is the decimal sign.
  const separator = /^"?Original"?;/i.test(text) ? ";" : /^"?Original"?\t/i.test(text) ? "\t" : ",";
  const lines: string[][] = [];
  let line: string[] = [], value = "", quoted = false;
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!;
    if (quoted) {
      if (char !== '"') value += char;
      else if (text[at + 1] === '"') { value += '"'; at++; }
      else quoted = false;
    } else if (char === '"' && !value) quoted = true;
    else if (char === separator) { line.push(value); value = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[at + 1] === "\n") at++;
      line.push(value); lines.push(line); line = []; value = "";
    } else value += char;
  }
  if (quoted) throw new Error("This file ends inside a quoted cell. Export it as CSV again.");
  if (value || line.length) { line.push(value); lines.push(line); }
  return lines;
}

/** Read a translator's spreadsheet. Texts left empty stay untranslated. */
export function parseTranslationCsv(input: string): Record<string, string> {
  const [header, ...lines] = csvLines(input);
  const column = (name: string) => header?.findIndex((item) => item.trim().toLowerCase() === name.toLowerCase()) ?? -1;
  const from = column("Original"), to = column("Translation");
  if (from < 0 || to < 0) throw new Error("The first row needs the columns Original and Translation.");
  const plain = (value = "") => (FORMULA.test(value.slice(1)) && value.startsWith("'") ? value.slice(1) : value).replace(/\r\n?/g, "\n");
  return Object.fromEntries(lines.flatMap((line) => {
    const source = plain(line[from]), translation = plain(line[to]).trim();
    return source && translation ? [[source, translation]] : [];
  }));
}
