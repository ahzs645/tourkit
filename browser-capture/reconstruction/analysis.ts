import { z } from "zod";
import { checkpointIndex } from "../checkpoint";
import { captureCoverage } from "../coverage";
import type { TutorialResponseFixture } from "../../simulation";
import type { BrowserCapturePackage, BrowserCaptureStep, JsonValue } from "../types";
import { parseBrowserCapture } from "../validation";
import { nameSchema, ruleSchema } from "./rules";

const step = z.number().int().positive();
const node = z.number().int().nonnegative();
export const proposalSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("name"), step, variable: nameSchema }),
  z.strictObject({
    kind: z.literal("check"),
    step,
    variable: nameSchema,
    operator: z.enum(["required", "equals", "contains", "minLength"]),
    expected: z.string().max(200).optional(),
    otherwise: step.optional(),
    success: step.optional(),
    message: z.string().max(200),
  }),
  z.strictObject({ kind: z.literal("bind"), step, node, template: z.string().min(1).max(2000) }),
  z.strictObject({ kind: z.literal("link"), step, node, to: step }),
  z.strictObject({ kind: z.literal("target"), step, node }),
  z.strictObject({ kind: z.literal("adapter"), step, rule: ruleSchema }),
  z.strictObject({
    kind: z.literal("collection"),
    step,
    path: z
      .string()
      .regex(/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+$/i)
      .max(200),
    name: nameSchema,
    required: z.array(nameSchema).max(20),
  }),
]);
export type Proposal = z.infer<typeof proposalSchema>;
export type Evidence = "Recorded" | "Verified" | "Simulated" | "Inferred" | "Unresolved";
export interface Finding {
  step: number;
  status: Evidence;
  detail: string;
  node?: number;
}
export interface Suggestion {
  change: Proposal;
  reason: string;
}
export interface ScreenNode {
  id: number;
  tag: string;
  role: string;
  label: string;
  leaf: boolean;
  control: boolean;
  required: boolean;
  visual: boolean;
  paged: boolean;
  missing: boolean;
  options: string[];
}
export interface Analysis {
  screens: ScreenNode[][];
  findings: Finding[];
  suggestions: Suggestion[];
}
type Obj = Record<string, JsonValue>;
function object(value?: JsonValue): Obj {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
const leafTags = /^(span|div|p|td|th|li|strong|small|h[1-6]|button|label|output|em|b|dd|dt|a)$/;
const word = (text: string) => text.trim().replace(/\s+/g, " ").slice(0, 90);
function inspect(root: JsonValue, assets: Set<string>) {
  const result: ScreenNode[] = [];
  const walk = (value: JsonValue): string => {
    const n = object(value);
    if (n.type === 3) return word(String(n.textContent ?? ""));
    const tag = String(n.tagName ?? "");
    const attrs = object(n.attributes);
    if (
      /^(head|script|style|noscript|meta|link|template)$/.test(tag) ||
      attrs.type === "password" ||
      attrs.type === "hidden" ||
      "hidden" in attrs ||
      attrs["aria-hidden"] === "true" ||
      /(?:^|\s)hidden(?:\s|$)/.test(String(attrs.class ?? "")) ||
      /display:\s*none/.test(String(attrs.style ?? "")) ||
      "data-tourkit-private" in attrs ||
      "data-private" in attrs ||
      "data-tourkit-mask" in attrs ||
      /(?:^|\s)rr-(?:mask|block)(?:\s|$)/.test(String(attrs.class ?? ""))
    )
      return "";
    const children = Array.isArray(n.childNodes) ? n.childNodes : [];
    const parts = children.map(walk);
    const text = word(parts.join(" "));
    if (typeof n.id !== "number" || !tag) return text;
    const leaf = leafTags.test(tag) && !children.some((child) => object(child).type === 2);
    const role = String(
      attrs.role || (tag === "input" ? attrs.type || "text" : tag === "a" && "download" in attrs ? "download" : tag),
    ).slice(0, 60);
    const visual = ["canvas", "iframe", "video", "img"].includes(tag) || "data-tourkit-capture-blocked" in attrs;
    const control =
      /^(button|a|input|select|textarea|summary)$/.test(tag) ||
      /^(button|option|menuitem|tab|checkbox|switch|combobox|listbox)$/.test(role);
    const paged = "aria-rowcount" in attrs || "data-virtualized" in attrs;
    const missing =
      tag === "img" && !String(attrs.src || "").startsWith("data:image/") && !assets.has(String(attrs.src || ""));
    const label = word(String(attrs["aria-label"] || attrs.alt || attrs.title || (control || leaf ? text : "") || tag));
    if (leaf || control || visual || paged || role === "alert" || role === "status" || tag === "ul" || tag === "ol")
      result.push({
        id: n.id,
        tag,
        role,
        label,
        leaf,
        control,
        visual,
        paged,
        missing,
        required: "required" in attrs || attrs["aria-required"] === "true",
        options: tag === "select" ? parts.filter(Boolean).slice(0, 50) : [],
      });
    return text;
  };
  walk(root);
  return result;
}

export function inspectScreens(capture: BrowserCapturePackage) {
  const assets = new Set(capture.assets?.map((asset) => asset.url));
  const cache = new Map<number, ScreenNode[]>();
  return capture.steps.map((item) => {
    let i = checkpointIndex(capture.events, item.atMs, item);
    while (i >= 0 && capture.events[i]?.type !== 2) i--;
    if (!cache.has(i)) cache.set(i, inspect(object(capture.events[i]?.data).node!, assets));
    return cache.get(i)!;
  });
}
const readableName = (label: string, fallback: string) => {
  const name = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 36);
  return nameSchema.safeParse(name).success ? name : fallback;
};
function collectionPair(fixtures: TutorialResponseFixture[], path: string) {
  const requests = fixtures.filter((f) => f.request.url === path && ["GET", "POST"].includes(f.request.method));
  const list = requests.find((f) => f.request.method === "GET");
  const seed = list?.response.body;
  if (
    requests.length !== 2 ||
    !requests.some((f) => f.request.method === "POST") ||
    !Array.isArray(seed) ||
    requests.some(
      (f) =>
        f.request.graphql || f.times !== undefined || (f.response.status ?? 200) < 200 || (f.response.status ?? 200) >= 300,
    )
  )
    return;
  const records = seed.filter(
    (row): row is import("../../simulation").SimulationRecord =>
      !!row && typeof row === "object" && !Array.isArray(row) && ["number", "string"].includes(typeof row.id),
  );
  if (records.length !== seed.length || new Set(records.map((record) => String(record.id))).size !== records.length) return;
  return { requests, records };
}
const sameTarget = (a: BrowserCaptureStep, b: BrowserCaptureStep) =>
  Boolean(
    a.target &&
      b.target &&
      a.target.nodeId === b.target.nodeId &&
      (a.target.documentId ?? a.sourceDocumentId) === (b.target.documentId ?? b.sourceDocumentId),
  );

/** Static suggestions have no proof of server behavior. They stay Inferred
 * until a separately exercised reference actually confirms a transition. */
export function analyzeCapture(capture: BrowserCapturePackage, enhanced = true): Analysis {
  const screens = inspectScreens(capture);
  const findings: Finding[] = captureCoverage(capture).findings.map((detail) => ({ step: 0, status: "Unresolved", detail }));
  const suggestions: Suggestion[] = [];
  const propose = (change: Proposal, reason: string) => {
    if (enhanced && suggestions.length < 300) suggestions.push({ change, reason });
  };
  const fields: { source: BrowserCaptureStep; name: string; options: string[] }[] = [];
  const observed = new Set<string>();
  for (const [i, item] of capture.steps.entries()) {
    if (item.disabled) continue;
    const step = i + 1;
    const nodes = screens[i]!;
    const active = nodes.find((n) => n.id === item.target?.nodeId);
    const label = item.target?.label || active?.label || item.title;
    const simulated = Boolean(
      item.rules?.length || item.variable || item.bindings?.length || item.condition || item.links?.length,
    );
    findings.push({ step, status: simulated ? "Simulated" : "Recorded", detail: item.title });
    if (item.target && !active) {
      findings.push({
        step,
        status: "Unresolved",
        detail: "Check the target in Preview. It is absent from the nearest full snapshot.",
      });
      const matches = nodes.filter((n) => n.control && n.label === label);
      if (matches.length === 1)
        propose({ kind: "target", step, node: matches[0]!.id }, "A single control has the recorded label.");
    }
    if (active && ["input", "change"].includes(item.action) && active.role !== "file") {
      const previous = fields.find((field) => sameTarget(item, field.source));
      const base = readableName(label, "answer" + step);
      const variable =
        item.variable ?? previous?.name ?? (fields.some((field) => field.name === base) ? base + "_" + step : base);
      if (!item.variable)
        propose({ kind: "name", step, variable }, "Keep the answer to " + word(label) + " across screens.");
      if (!previous) fields.push({ source: item, name: variable, options: active.options });
      if (!item.condition && active.required)
        propose(
          { kind: "check", step, variable, operator: "required", message: "Complete this field." },
          "The recorded field is marked required.",
        );
    }
    // Save → correction of the same field → Save → result. Confirm visually
    // before skipping a recorded error for valid answers.
    const prior = capture.steps[i - 1],
      correction = capture.steps[i + 1],
      retry = capture.steps[i + 2],
      result = capture.steps[i + 3];
    const field = prior && fields.find((f) => sameTarget(f.source, prior));
    if (
      item.action === "click" &&
      field &&
      correction &&
      retry &&
      result &&
      ![prior, correction, retry, result].some((x) => x?.disabled) &&
      sameTarget(correction, prior!) &&
      sameTarget(item, retry) &&
      !item.nextStepId &&
      !item.finishOnSuccess &&
      screens[i + 1]?.some((n) => n.role === "alert" && n.label !== n.tag)
    ) {
      for (const index of [i, i + 2])
        if (!capture.steps[index]!.condition)
          propose(
            {
              kind: "check",
              step: index + 1,
              variable: field.name,
              operator: "required",
              success: i + 4,
              otherwise: i + 2,
              message: "Enter a " + field.name.replaceAll("_", " ") + " before saving.",
            },
            "An alert precedes a correction and a second save. Confirm the required check.",
          );
    }
    if (fields.length && !item.bindings?.length && item.action === "continue") {
      const added = nodes.filter(
        (n) => n.leaf && ["li", "output", "strong"].includes(n.tag) && !observed.has(n.tag + "|" + n.label),
      );
      const primary = fields.filter((f) => !f.options.length);
      if (added.length === 1 && primary.length === 1) {
        const output = added[0]!;
        let template = "{{" + primary[0]!.name + "}}";
        for (const choice of fields.filter((f) => f.options.length)) {
          const suffix = choice.options.find((option) => output.label.endsWith(option));
          const delimiter = suffix && output.label.slice(0, -suffix.length).match(/( [·/|–-] |, )$/)?.[1];
          if (delimiter) template += delimiter + "{{" + choice.name + "}}";
        }
        propose({ kind: "bind", step, node: output.id, template }, "A new result appeared after the recorded input.");
      }
    }
    const unmapped = nodes.filter(
      (n) =>
        n.control &&
        n.id !== item.target?.nodeId &&
        !item.links?.some((l) => l.target.nodeId === n.id) &&
        !item.rules?.some((rule) => "node" in rule && rule.node === n.id),
    );
    if (unmapped.length)
      findings.push({
        step,
        status: "Unresolved",
        detail: unmapped.length + " other controls have no assigned action here. Check Interaction coverage for this step.",
      });
    for (const n of nodes) {
      observed.add(n.tag + "|" + n.label);
      if (item.rules?.some((rule) => "node" in rule && rule.node === n.id)) continue;
      if (n.paged || n.missing || (n.visual && n.tag !== "img")) {
        findings.push({
          step,
          node: n.id,
          status: "Unresolved",
          detail: n.paged
            ? "Only mounted rows are available. Supply a list."
            : n.missing
              ? "Missing image. Choose a bundled fallback."
              : "Visual region needs a reviewed image or clickable region.",
        });
      }
      if (n.role === "file")
        propose(
          {
            kind: "adapter",
            step,
            rule: {
              kind: "upload",
              node: n.id,
              variable: "sample" + n.id,
              files: [{ name: "example.txt", content: "Synthetic practice sample" }],
            },
          },
          "Offer a sample file without opening a system file picker.",
        );
      else if (n.role === "download" || (n.control && /^download\b/i.test(n.label)))
        propose(
          {
            kind: "adapter",
            step,
            rule: {
              kind: "download",
              node: n.id,
              file: {
                name: "result.txt",
                content: fields.map((f) => f.name + " = {{" + f.name + "}}").join("\n") || "Practice export",
              },
            },
          },
          "Create a local text download from learner values.",
        );
      else if (["switch", "checkbox"].includes(n.role) && n.tag !== "input")
        propose(
          { kind: "adapter", step, rule: { kind: "toggle", node: n.id, variable: "toggle" + n.id } },
          "This custom toggle has no active script in replay.",
        );
      else if (
        n.control &&
        !item.links?.some((link) => link.target.nodeId === n.id) &&
        n.id !== item.target?.nodeId &&
        /^(cancel|go back|close)$/i.test(n.label)
      ) {
        const start = screens
          .slice(0, i)
          .findLastIndex((screen, index) => !capture.steps[index]!.disabled && !screen.some((c) => c.id === n.id));
        if (start >= 0)
          propose(
            { kind: "link", step, node: n.id, to: start + 1 },
            "Return to the last screen before this control appeared.",
          );
      }
    }
  }
  for (const fixture of capture.services?.fixtures ?? []) {
    const url = fixture.request.url;
    const name = url.split("/").at(-1);
    if (
      name &&
      /^\/[a-zA-Z0-9_/-]+$/.test(url) &&
      nameSchema.safeParse(name).success &&
      fixture.request.method === "POST" &&
      collectionPair(capture.services?.fixtures ?? [], url) &&
      !capture.services?.collections?.some((collection) => collection.path === url) &&
      !suggestions.some((s) => s.change.kind === "collection" && s.change.path === url)
    )
      propose(
        { kind: "collection", step: 1, path: url, name, required: [] },
        "List and creation requests share a path. Replace exact fixtures on this path with a stateful collection.",
      );
  }
  return { screens, findings, suggestions };
}

export function applyProposals(capture: BrowserCapturePackage, proposals: unknown, screens = inspectScreens(capture)) {
  const changes = z.array(proposalSchema).max(300).parse(proposals);
  const steps = structuredClone(capture.steps);
  let services = capture.services;
  const at = (number: number) => {
    const item = steps[number - 1];
    if (!item || item.disabled) throw new Error("Unavailable step " + number);
    return item;
  };
  for (const change of changes) {
    const item = at(change.step);
    const get = (nodeId: number) => {
      const n = screens[change.step - 1]?.find((n) => n.id === nodeId);
      if (!n) throw new Error("Unknown control " + nodeId + " on step " + change.step);
      return n;
    };
    const ref = (id: number) => ({
      nodeId: id,
      label: get(id).label,
      ...(item.sourceDocumentId ? { documentId: item.sourceDocumentId } : {}),
    });
    switch (change.kind) {
      case "name":
        if (!["input", "change"].includes(item.action)) throw new Error("Only an input or change step can save a field.");
        item.variable = change.variable;
        break;
      case "target":
        if (!get(change.node).control) throw new Error("Select a captured control.");
        item.target = ref(change.node);
        break;
      case "check": {
        const { step: _, kind: __, success, otherwise, ...check } = change;
        if (["equals", "contains"].includes(check.operator) && !check.expected)
          throw new Error("Supply the expected answer.");
        item.condition = { ...check, ...(otherwise ? { otherwise: at(otherwise).id } : {}) };
        if (success) {
          item.nextStepId = at(success).id;
          delete item.finishOnSuccess;
        }
        break;
      }
      case "bind":
        if (!get(change.node).leaf) throw new Error("Bind only a text label.");
        item.bindings = [
          ...(item.bindings ?? []).filter((b) => b.target.nodeId !== change.node),
          { target: ref(change.node), template: change.template },
        ];
        break;
      case "link":
        if (change.to === change.step || !get(change.node).control || item.target?.nodeId === change.node)
          throw new Error("Use an alternate control and a different destination.");
        item.links = [
          ...(item.links ?? []).filter((link) => link.target.nodeId !== change.node),
          { target: ref(change.node), stepId: at(change.to).id },
        ];
        break;
      case "adapter": {
        const rule = change.rule;
        if ("node" in rule) {
          const n = get(rule.node);
          if ((rule.kind === "image" || rule.kind === "hotspot") && !n.visual) throw new Error("Choose a visual target.");
          if (rule.kind === "hotspot" && !steps.some((s) => s.id === rule.destination && !s.disabled && s !== item))
            throw new Error("Choose another included step for this region.");
        }
        item.rules = [...(item.rules ?? []), rule];
        break;
      }
      case "collection": {
        const pair = collectionPair(services?.fixtures ?? [], change.path);
        if (!pair) throw new Error("Use a successful list with unique record IDs and a single create request.");
        services = {
          ...services,
          fixtures: services!.fixtures!.filter((f) => !pair.requests.includes(f)),
          collections: [
            ...(services?.collections ?? []),
            { name: change.name, path: change.path, records: pair.records, required: change.required },
          ],
        };
        break;
      }
    }
  }
  const result = parseBrowserCapture({
    ...capture,
    steps,
    ...(services ? { services } : {}),
    privacy: { mode: "unreviewed" },
    updatedAt: new Date().toISOString(),
  });
  const names = new Set<string>();
  for (const item of result.steps.filter((s) => !s.disabled)) {
    if (item.variable) names.add(item.variable);
    for (const rule of item.rules ?? [])
      if ("variable" in rule) {
        names.add(rule.variable);
        if (rule.kind === "upload") names.add(rule.variable + "_content");
      }
  }
  const requireName = (name: string) => {
    if (!names.has(name)) throw new Error("Undefined variable " + name + ". Include its input assignment.");
  };
  for (const change of changes) {
    if (change.kind === "check") requireName(change.variable);
    if (change.kind === "adapter" && change.rule.kind === "calculate") {
      for (const operand of [change.rule.left, change.rule.right]) if (typeof operand === "string") requireName(operand);
    }
    if (change.kind === "bind" || change.kind === "adapter")
      for (const m of JSON.stringify(change).matchAll(/\{\{([a-zA-Z][a-zA-Z0-9_]*)\}\}/g)) requireName(m[1]!);
  }
  return result;
}
