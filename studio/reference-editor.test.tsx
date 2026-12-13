// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import type { TutorialStep, TutorialStepReference } from "../core/schema";
import { StepReference } from "../player/step-reference";
import { ReferenceEditor } from "./reference-editor";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("edits a table and supporting help independently, and removes empty references", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let reference: TutorialStepReference | undefined;
  const render = () => root.render(<ReferenceEditor value={reference} onChange={next => { reference = next; render(); }} />);
  const click = async (text: string) => {
    const button = [...container.querySelectorAll("button")].find(item => item.textContent === text);
    await act(async () => { button!.click(); });
  };
  try {
    await act(async () => { render(); });
    await click("Add decision table");
    await click("Add option");
    await click("Add FAQ");
    await click("Add troubleshooting");
    await click("Add related tutorial");
    expect(reference?.decision?.rows).toHaveLength(2);
    expect(container.querySelector('[aria-label="Option 2 column 3"]')).toBeTruthy();
    await click("Remove row 1");
    expect(reference?.decision?.rows).toHaveLength(1);
    await click("Remove table");
    expect(reference?.related).toHaveLength(1);
    await click("Remove entry 1");
    await click("Remove entry 1");
    await click("Remove link 1");
    expect(reference).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("gives the learner row headers and keyboard-accessible help without an advance action", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const step: TutorialStep = {
    id: "review", advanceDelayMs: 250, overlay: { title: "Review", body: "Select.", showProgress: true },
    reference: { decision: { title: "Which?", columns: ["Option", "Effect", "Verify"], rows: [["A", "New", "List"]] },
      faq: [{ question: "Why?", answer: "Because." }], related: [{ title: "Next", href: "/learn" }] },
  };
  try {
    await act(async () => root.render(<StepReference step={step} />));
    expect(container.querySelector('th[scope="row"]')?.textContent).toBe("A");
    expect(container.querySelectorAll("summary")).toHaveLength(3);
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/learn");
    expect(container.querySelector("button")).toBeNull();
  } finally { await act(async () => root.unmount()); }
});
