/** A written procedure, pasted from a document, as lesson steps. */

export interface OutlineAnswer { label: string; right: boolean; /** Shown after choosing this wrong answer. */ feedback?: string }
export interface OutlineStep { title: string; instruction: string; answers?: OutlineAnswer[] }
export interface Outline { title?: string; steps: OutlineStep[]; /** What stops these steps from being added. */ problems: string[] }

const MAX_TITLE = 200;
const MAX_INSTRUCTION = 4_000;
export const MAX_OUTLINE_STEPS = 200;
export const MAX_ANSWERS = 8;
/** A longer line reads as an instruction, so its heading is shortened. */
const HEADING_LENGTH = 90;

const NUMBERED = /^(?:step\s+\d{1,3}\s*[.:)\-–—]?|\d{1,3}[.)])\s+/i;
const LETTERED = /^[a-z][.)]\s+/i;
const BULLET = /^[-*+•‣◦▪●–☐☑✓]\s+/;
const CHECKBOX = /^\[([ xX])\]\s+/;

function plain(text: string): string {
  return text.replace(/!?\[([^\]]+)\]\([^)\s]+\)/g, "$1").replace(/(\*\*|__)(?=\S)(.+?)\1/g, "$2")
    .replace(/(^|[\s(])[*_](?=\S)([^*_]+?)[*_](?=$|[\s.,:;!?)])/g, "$1$2").replace(/`([^`]+)`/g, "$1").trim();
}

/** "Heading | text". A heading that ends in a bar has no text. */
function barred(text: string): [string, string] | undefined {
  const match = /^(.*?\S)\s+\|(?:\s+(.*))?$/.exec(text);
  return match ? [match[1]!, match[2] ?? ""] : undefined;
}

function firstSentence(text: string): [string, string] | undefined {
  for (const match of text.matchAll(/([.!?])\s+(?=[\p{Lu}\d“"])/gu)) {
    const head = text.slice(0, match.index + 1);
    if (head.length > HEADING_LENGTH) return undefined;
    if (match[1] !== "." || !/(?:^|[\s(])(?:\p{L}|e\.g|i\.e|etc|vs|no|dr|mr|mrs|ms|st)\.$/iu.test(head)) return [head, text.slice(match.index + match[0].length)];
  }
  return undefined;
}

function toStep(line: string, rest: string[]): OutlineStep {
  const split = barred(line);
  const bold = /^(\*\*|__)(.+?)\1[:.]?\s+(\S.*)$/.exec(line);
  let [title, text] = split ?? (bold ? [bold[2]!, bold[3]!] : [line, ""]);
  title = plain(title); text = plain(text).replace(/^[:–—-]\s+/, "");
  if (!split && !bold) {
    const sentence = firstSentence(title);
    if (sentence) [title, text] = sentence;
    else if (title.length > HEADING_LENGTH) {
      text = title;
      title = title.slice(0, HEADING_LENGTH - 15).replace(/\s+\S*$/, "") + "…";
    }
    title = title.replace(/([^.])[.:]$/, "$1");
  }
  return { title: title.slice(0, MAX_TITLE), instruction: [text, ...rest].filter(Boolean).join("\n") };
}

/** "To add a team:" introduces the list, so it names the lesson "Add a team". */
function introTitle(line: string): string {
  const title = plain(line).replace(/[:.]$/, "").replace(/^(?:how\s+)?to\s+(?=\S)/i, "");
  return title.charAt(0).toUpperCase() + title.slice(1);
}

interface Line { indent: number; text: string; kind: "blank" | "heading" | "numbered" | "bullet" | "text"; level: number }

function readLine(raw: string): Line {
  const indent = /^\s*/.exec(raw)![0].replace(/\t/g, "    ").length;
  const text = raw.trim();
  const heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(text);
  if (!text) return { indent, text, kind: "blank", level: 0 };
  if (heading) return { indent, text: heading[2]!, kind: "heading", level: heading[1]!.length };
  const numbered = NUMBERED.exec(text) ?? (indent ? LETTERED.exec(text) : null);
  if (numbered) return { indent, text: text.slice(numbered[0].length), kind: "numbered", level: 0 };
  const bullet = BULLET.exec(text);
  if (bullet) return { indent, text: text.slice(bullet[0].length), kind: "bullet", level: 0 };
  return { indent, text, kind: indent && CHECKBOX.test(text) ? "bullet" : "text", level: 0 };
}

/**
 * Each top-level list item becomes a step. Lines under an item belong to its
 * instructions, and nested `[x]` / `[ ]` items are the answers of a question.
 * Without a list, each paragraph or line is a step.
 */
export function parseOutline(input: string): Outline {
  const lines = input.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").split("\n").map(readLine);
  const steps: OutlineStep[] = [];
  const problems: string[] = [];
  let title: string | undefined;
  let open: { line: string; rest: string[]; answers: OutlineAnswer[] } | undefined;
  const close = () => {
    if (!open) return;
    const step = toStep(open.line, open.rest);
    if (step.instruction.length > MAX_INSTRUCTION) problems.push(`“${step.title}” is too long. Keep its instructions under ${MAX_INSTRUCTION} characters.`);
    if (open.answers.length) {
      step.answers = open.answers;
      const right = open.answers.filter(answer => answer.right).length;
      if (right !== 1) problems.push(`“${step.title}” needs exactly one right answer. Mark it with [x].`);
      if (open.answers.length < 2) problems.push(`“${step.title}” needs at least two answers.`);
      if (open.answers.length > MAX_ANSWERS) problems.push(`“${step.title}” has more than ${MAX_ANSWERS} answers.`);
      if (new Set(open.answers.map(answer => answer.label)).size < open.answers.length) problems.push(`“${step.title}” lists the same answer twice.`);
    }
    if (step.title) steps.push(step);
    open = undefined;
  };
  const start = (line: string) => { close(); open = { line, rest: [], answers: [] }; };

  const structured = lines.some(line => ["numbered", "bullet", "heading"].includes(line.kind));
  const items = lines.filter(line => line.kind === "numbered" || line.kind === "bullet");
  const topIndent = Math.min(...items.map(line => line.indent));
  if (!structured) {
    const blocks = lines.reduce<string[][]>((all, line) => {
      if (line.kind === "blank") all.push([]);
      else all.at(-1)!.push(line.text);
      return all;
    }, [[]]).filter(block => block.length);
    if (blocks[0]?.[0]?.endsWith(":") && (blocks.length > 1 || blocks[0].length > 1)) {
      title = introTitle(blocks[0].shift()!);
      if (!blocks[0].length) blocks.shift();
    }
    const paragraphs = blocks.length > 1 && blocks.some(block => block.length > 1);
    for (const block of blocks) for (const [index, line] of block.entries()) {
      if (paragraphs && index) open!.rest.push(plain(line));
      else start(line);
    }
  } else {
    const intro: string[] = [];
    let numbered = false;
    let listed = false;
    for (const line of lines) {
      if (line.kind === "blank") continue;
      if (line.kind === "heading") {
        numbered = false;
        if (line.level === 1 && title === undefined && !listed && !open) { title = plain(line.text); continue; }
        start(line.text.includes(" |") ? line.text : `${line.text} |`);
        listed = true;
        continue;
      }
      const item = line.kind !== "text";
      // "- [ ] Save" is a checklist entry; an answer sits under its question.
      const nested = item && (line.indent > topIndent + 1 || (line.kind === "bullet" && numbered));
      if (item && !nested) {
        numbered = line.kind === "numbered";
        listed = true;
        start(line.text.replace(CHECKBOX, ""));
        continue;
      }
      if (!open) { intro.push(line.text); continue; }
      const check = nested ? CHECKBOX.exec(line.text) : null;
      if (check) {
        const [label, feedback] = barred(line.text.slice(check[0].length)) ?? [line.text.slice(check[0].length), ""];
        open.answers.push({ label: plain(label).slice(0, MAX_TITLE), right: check[1] !== " ", ...(feedback ? { feedback: plain(feedback) } : {}) });
      } else open.rest.push((nested ? "- " : "") + plain(line.text));
    }
    if (intro.length) {
      close();
      if (title === undefined && intro[0]!.length <= HEADING_LENGTH) title = introTitle(intro.shift()!);
      if (intro.length) steps.unshift(toStep(intro[0]!, intro.slice(1).map(plain)));
    }
  }
  close();
  if (steps.length > MAX_OUTLINE_STEPS) problems.push(`Add up to ${MAX_OUTLINE_STEPS} steps at a time.`);
  return { ...(title ? { title: title.slice(0, MAX_TITLE) } : {}), steps, problems };
}

const bar = (text: string) => text.replace(/\s\|(?=\s|$)/g, " –");

/** The same steps as text that `parseOutline` reads back. */
export function outlineText(steps: readonly OutlineStep[]): string {
  return steps.map((step, index) => {
    const [first = "", ...rest] = step.instruction.split("\n").map(line => line.trim()).filter(Boolean);
    return [`${index + 1}. ${bar(step.title)} |${first && ` ${first}`}`, ...rest.map(line => `   ${line}`),
      ...(step.answers ?? []).map(answer => `   [${answer.right ? "x" : " "}] ${bar(answer.label)}${answer.feedback ? ` | ${answer.feedback.replace(/\s*\n\s*/g, " ")}` : ""}`),
    ].join("\n");
  }).join("\n");
}

const BLANK = /\{\{\s*([^{}\n]{1,60}?)\s*\}\}/g;

/** Names written as `{{product}}`, to fill in each time saved steps are used. */
export function outlineBlanks(text: string): string[] {
  return [...new Set([...text.matchAll(BLANK)].map(match => match[1]!))];
}

export function fillOutline(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(BLANK, (blank, name: string) => (Object.hasOwn(values, name) && values[name]!.trim()) || blank);
}
