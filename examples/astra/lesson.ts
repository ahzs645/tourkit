import { z } from "zod";
import { evaluateTutorialCheck } from "../../core/checks";
import { TutorialCheckSchema } from "../../core/schema";
import { applyProjectAction, createProjectFixture, type ProjectPriority, type ProjectState } from "../studio/project-model";

export const model = "gpt-6.3-astra";
const priority = z.enum(["low", "medium", "high"]);
const projectName = z.string().trim().min(1).max(80);
const atMs = z.number().int().min(0).max(180_000);
export const demoSchema = z.strictObject({
  project: projectName, priority, namedAt: atMs, selectedAt: atMs, savedAt: atMs,
}).refine(d => Math.max(d.namedAt, d.selectedAt) <= d.savedAt, "The save must follow the edits.");

export const recordingSchema = z.strictObject({
  demo: demoSchema,
  frame: z.string().max(1_500_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]{64,}={0,2}$/),
  audio: z.string().max(6_000_000).regex(/^data:audio\/(webm|mp4|ogg|wav|mpeg);base64,[A-Za-z0-9+/]{64,}={0,2}$/).optional(),
  notes: z.string().trim().max(1200),
}).refine(r => !!r.notes !== !!r.audio, "Provide either a voice explanation or notes.");

// Only descriptive data crosses the model boundary. Actions, customer tiers and
// grading stay in this host. An unclear recording must never turn into a rule.
const brief = z.string().trim().min(1).max(200);
export const interpretationSchema = z.strictObject({
  status: z.enum(["supported", "unclear"]),
  objective: brief,
  evidence: z.string().trim().min(1).max(600),
  standard: priority,
  enterprise: priority,
  reason: brief,
  customer: z.string().trim().min(1).max(44),
  project: projectName,
  assessmentCustomer: z.string().trim().min(1).max(44),
  feedback: z.strictObject({ low: brief, medium: brief, high: brief }),
});
export type Recording = z.infer<typeof recordingSchema>;
export type Demonstration = Recording["demo"];
export type Interpretation = z.infer<typeof interpretationSchema>;
export type Lesson = { source: "sample" | "astra" | "import" | "local"; demo: Demonstration; rule: Interpretation };

export const trainer = "Atlas Freight";
export const sample: Lesson = {
  source: "sample",
  demo: { project: "Portal rollout", priority: "high", namedAt: 900, selectedAt: 5700, savedAt: 8200 },
  rule: {
    status: "supported", objective: "Choose project priority from the customer’s agreement.",
    evidence: "We normally use Medium. This customer has an enterprise agreement, so we need to select High.",
    standard: "medium", enterprise: "high",
    reason: "An enterprise agreement overrides the usual Medium priority.",
    customer: "Cedar Labs", project: "Client onboarding", assessmentCustomer: "Riverlight Studio",
    feedback: {
      low: "Low misses the enterprise commitment. Check the agreement next to the customer name.",
      medium: "Medium is the usual choice. Cedar Labs has an enterprise agreement, so the exception applies.",
      high: "High honours the enterprise agreement.",
    },
  },
};

export function validateRule(demo: Demonstration, raw: unknown, notes?: string): Interpretation {
  const rule = interpretationSchema.parse(raw);
  if (rule.status !== "supported" || rule.enterprise !== demo.priority || rule.standard === rule.enterprise) {
    throw new Error("The explanation needs a clear default and an enterprise exception that matches the saved priority.");
  }
  const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (notes && (!normalize(rule.evidence) || !normalize(notes).includes(normalize(rule.evidence)))) {
    throw new Error("The quoted evidence doesn’t match your notes. Review the recording and try again.");
  }
  if (new Set([trainer, rule.customer, rule.assessmentCustomer].map(normalize)).size !== 3) {
    throw new Error("The practice customers need to be different. Please regenerate.");
  }
  return rule;
}

/** Offline authors supply the missing counterexample explicitly. */
export function localRule(demo: Demonstration, standard: ProjectPriority, evidence: string) {
  const enterprise = demo.priority;
  const title = (s: string) => s[0].toUpperCase() + s.slice(1);
  function coach(choice: ProjectPriority) {
    if (choice === enterprise) return `${title(choice)} matches the enterprise agreement.`;
    const lead = choice === standard ? `${title(choice)} is the usual priority.` : `${title(choice)} doesn’t fit this agreement.`;
    return `${lead} Cedar Labs has an enterprise agreement, so use ${title(enterprise)} for this project.`;
  }
  return validateRule(demo, {
    ...sample.rule, standard, enterprise, evidence,
    project: demo.project.toLowerCase() === "client onboarding" ? "Team rollout" : "Client onboarding",
    reason: `Use ${title(enterprise)} for enterprise agreements and ${title(standard)} for standard agreements.`,
    feedback: {low: coach("low"), medium: coach("medium"), high: coach("high")},
  });
}

export function openProject(name: string) {
  const opened = applyProjectAction(createProjectFixture("empty-project-list"), "projects.open-create").state;
  return applyProjectAction(opened, "projects.set-name", { name }).state;
}

export function selectPriority(state: ProjectState, priority: ProjectPriority) {
  return applyProjectAction(state, "projects.set-priority", { priority }).state;
}

export function replay(demo: Demonstration, ms: number) {
  let state = openProject(ms >= demo.namedAt ? demo.project : "");
  if (ms >= demo.selectedAt) state = selectPriority(state, demo.priority);
  return ms >= demo.savedAt ? applyProjectAction(state, "projects.save").state : state;
}

export function trySave(state: ProjectState, rule: Interpretation) {
  const next = applyProjectAction(state, "projects.save").state;
  const check = TutorialCheckSchema.parse({ all: [
    { path: "projects", where: { name: rule.project, priority: rule.enterprise }, count: { min: 1 }, mode: "delta" },
    { path: "surfaces.create.open", equals: false },
  ] });
  if (evaluateTutorialCheck(check, next, state).satisfied) return { state: next, error: "" };
  const error = state.draft.name.trim() !== rule.project
    ? `Use the project name “${rule.project}” from the brief.`
    : rule.feedback[state.draft.priority];
  return { state, error };
}
