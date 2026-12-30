// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { parseBrowserCapture } from "../browser-capture";
import { createCaptureStudioSample } from "../browser-capture-studio/sample";
import { captureWithOnlyStep } from "./capture-step";

it("makes a valid one-step capture out of an edited lesson with branches", () => {
  const sample = createCaptureStudioSample();
  const [first, second, third] = sample.steps;
  const target = first!.target!;
  const textEdit = (stepId: string) => ({ stepId, target, nodeId: 1, text: `Text on ${stepId}` });
  const capture = parseBrowserCapture({
    ...sample,
    manifest: { mode: "interface", requires: ["rrweb", "sandboxed-dom"], entryStepId: second!.id },
    steps: [
      { ...first!, nextStepId: third!.id, links: [{ target, stepId: second!.id }],
        condition: { variable: "name", operator: "required", otherwise: second!.id },
        rules: [{ kind: "hotspot", node: 1, x: 0, y: 0, width: 1, height: 1, label: "Go", destination: second!.id }] },
      ...sample.steps.slice(1),
    ],
    textEdits: [textEdit(first!.id), textEdit(second!.id)],
    elementEdits: [{ id: "page", target, text: "Everywhere" }, { id: "here", target, stepId: first!.id, text: "Here" }, { id: "there", target, stepId: second!.id, text: "There" }],
  });
  for (const step of capture.steps) expect(() => parseBrowserCapture(captureWithOnlyStep(capture, step))).not.toThrow();
  const alone = captureWithOnlyStep(capture, capture.steps[0]!);
  expect(alone.textEdits).toEqual([textEdit(first!.id)]);
  expect(alone.elementEdits!.map(({ id }) => id)).toEqual(["page", "here"]);
  expect(alone.steps[0]).toMatchObject({ id: first!.id, target, condition: { variable: "name" } });
});
