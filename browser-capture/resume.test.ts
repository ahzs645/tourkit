import { describe, expect, it } from "vitest";
import { canResumeCaptureAt } from "./resume";
import type { BrowserCapturePackage, BrowserCaptureStep } from "./types";

/** IDs of the steps a new session could open at. */
function resumable(steps: (Partial<BrowserCaptureStep> & { id: string })[]) {
  const capture = { steps: steps.map((step) => ({ title: step.id, instruction: "", atMs: 0, action: "click", ...step })) } as BrowserCapturePackage;
  return steps.map((step) => step.id).filter((id) => canResumeCaptureAt(capture, id));
}
const shows = (template: string) => ({ bindings: [{ target: { nodeId: 1 }, template }] });

describe("resuming a captured lesson", () => {
  it("opens any published step when no answer is carried between steps", () => {
    expect(resumable([
      { id: "open" }, { id: "hidden", disabled: true },
      // Its own check asks again, so nothing is missing.
      { id: "name", action: "input", variable: "name", condition: { variable: "name", operator: "required" } },
      { id: "done" },
    ])).toEqual(["open", "name", "done"]);
  });

  it("stops at the step that asks for an answer used elsewhere", () => {
    expect(resumable([{ id: "open" }, { id: "name", variable: "name" }, { id: "wait" }, { id: "result", ...shows("Hello {{name}}") }, { id: "end" }]))
      .toEqual(["open", "name"]);
    expect(resumable([
      { id: "amount", variable: "amount" }, { id: "total", rules: [{ kind: "calculate", variable: "total", left: "amount", operator: "add", right: 1, decimals: 0 }] },
    ])).toEqual(["amount"]);
    expect(resumable([
      { id: "file", rules: [{ kind: "upload", node: 1, variable: "file", files: [{ name: "a.txt", content: "A" }] }] }, { id: "read", ...shows("{{file_content}}") },
    ])).toEqual(["file"]);
  });

  it("does not open a question that also shows the answer an earlier step stored", () => {
    expect(resumable([{ id: "first", variable: "name" }, { id: "second", variable: "name", ...shows("Hello {{name}}") }])).toEqual(["first"]);
  });

  it("stops after a step that adds to a simulated list", () => {
    expect(resumable([
      { id: "add", rules: [{ kind: "put", collection: "orders", key: "1", value: "Paper" }] },
      { id: "list", rules: [{ kind: "rows", node: 1, collection: "orders", items: [], pageSize: 5 }] },
    ])).toEqual(["add"]);
  });

  it("follows branches: a path that never stores the answer stays open", () => {
    expect(resumable([
      { id: "choose", nextStepId: "ask", links: [{ target: { nodeId: 1 }, stepId: "tour" }] },
      { id: "ask", variable: "name" }, { id: "greet", ...shows("{{name}}"), finishOnSuccess: true },
      { id: "tour" }, { id: "end" },
    ])).toEqual(["choose", "ask", "tour", "end"]);
    // A retry loop returns to the question itself.
    expect(resumable([
      { id: "ask", variable: "name", condition: { variable: "name", operator: "required", otherwise: "help" } },
      { id: "greet", ...shows("{{name}}"), finishOnSuccess: true }, { id: "help", nextStepId: "ask" },
    ])).toEqual(["ask"]);
  });
});
