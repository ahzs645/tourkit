import { z } from "zod";
import { renderTemplate } from "../practice";

export const nameSchema = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/)
  .refine((value) => !["constructor", "prototype"].includes(value));
const node = z.number().int().nonnegative();
const text = z.string().max(2000);
const label = z.string().trim().min(1).max(120);
const fraction = z.number().min(0).max(1);
const operand = z.union([z.number().finite(), nameSchema]);
const filename = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}\.txt$/);
const file = z.strictObject({ name: filename, content: z.string().max(8192) });

/** Data-only adapters. Untrusted proposals cannot supply code, HTML, URLs or CSS. */
export const ruleSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("calculate"),
      variable: nameSchema,
      left: operand,
      operator: z.enum(["add", "subtract", "multiply", "divide"]),
      right: operand,
      decimals: z.number().int().min(0).max(6),
    }),
    z.strictObject({ kind: z.literal("put"), collection: nameSchema, key: text, value: text }),
    z.strictObject({ kind: z.literal("remove"), collection: nameSchema, key: text }),
    z.strictObject({
      kind: z.literal("rows"),
      node,
      collection: nameSchema,
      items: z.array(text).max(500),
      pageSize: z.number().int().min(1).max(50),
    }),
    z.strictObject({ kind: z.literal("upload"), node, variable: nameSchema, files: z.array(file).min(1).max(10) }),
    z.strictObject({ kind: z.literal("download"), node, file }),
    z.strictObject({ kind: z.literal("choice"), node, variable: nameSchema, options: z.array(label).min(1).max(50) }),
    z.strictObject({ kind: z.literal("toggle"), node, variable: nameSchema }),
    z.strictObject({
      kind: z.literal("stream"),
      node,
      messages: z.array(text).min(1).max(50),
      intervalMs: z.number().int().min(100).max(60000),
    }),
    z.strictObject({ kind: z.literal("image"), node, asset: label }),
    z.strictObject({
      kind: z.literal("hotspot"),
      node,
      label,
      x: fraction,
      y: fraction,
      width: fraction,
      height: fraction,
      destination: z.string().min(1).max(160),
    }),
  ])
  .superRefine((rule, ctx) => {
    if (
      rule.kind === "hotspot" &&
      (rule.width <= 0 || rule.height <= 0 || rule.x + rule.width > 1 || rule.y + rule.height > 1)
    )
      ctx.addIssue({ code: "custom", message: "The region must fit inside its target." });
    if (rule.kind === "upload" && new Set(rule.files.map((f) => f.name)).size !== rule.files.length)
      ctx.addIssue({ code: "custom", message: "Sample files need distinct names." });
  });
export type PracticeRule = z.infer<typeof ruleSchema>;
export type PracticeState = ReturnType<typeof practiceState>;
export function practiceState() {
  return {
    variables: new Map<string, string>(),
    tables: new Map<string, Map<string, string>>(),
    files: new Map<string, string>(),
  };
}

const MAX_TEXT = 32000;
export function interpolate(template: string, vars: Map<string, string>): string {
  let size = template.length;
  for (const match of template.matchAll(/\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/g)) {
    size += vars.get(match[1]!)?.length ?? 0;
    if (size > MAX_TEXT) throw new Error("The result is too long. Shorten your answer.");
  }
  return renderTemplate(template, vars);
}

/** Commit only if the complete successful transition can be simulated. */
export function commitRules(rules: PracticeRule[], state: PracticeState) {
  const variables = new Map(state.variables);
  const tables = new Map(state.tables);
  for (const rule of rules) {
    if (rule.kind === "calculate") {
      const read = (operand: number | string) => {
        if (typeof operand === "number") return operand;
        const value = variables.get(operand)?.trim();
        if (!value || !Number.isFinite(Number(value))) throw new Error("Enter a number for " + operand + ".");
        return Number(value);
      };
      const a = read(rule.left),
        b = read(rule.right);
      if (rule.operator === "divide" && b === 0) throw new Error("Choose a divisor other than zero.");
      const value =
        rule.operator === "add"
          ? a + b
          : rule.operator === "subtract"
            ? a - b
            : rule.operator === "multiply"
              ? a * b
              : a / b;
      if (!Number.isFinite(value)) throw new Error("The calculated number is out of range.");
      variables.set(rule.variable, value.toFixed(rule.decimals));
    } else if (rule.kind === "put" || rule.kind === "remove") {
      const table = new Map(tables.get(rule.collection));
      const key = interpolate(rule.key, variables).trim();
      if (!key || key.length > 256) throw new Error("Enter a record name up to 256 characters long.");
      if (rule.kind === "put") table.set(key, interpolate(rule.value, variables));
      else table.delete(key);
      if (table.size > 500) throw new Error("This practice list is full.");
      tables.set(rule.collection, table);
    }
  }
  for (const [key, value] of variables) state.variables.set(key, value);
  state.tables = tables;
}
