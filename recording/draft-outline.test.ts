import { describe, expect, it } from "vitest";
import { parseOutline } from "../shared/outline";
import { createTutorialRecordingDraft, insertDraftOutline, insertDraftStep } from "./draft";
import { deserializeTutorialRecordingDraft, serializeTutorialRecordingDraft } from "./serialization";

const { steps } = parseOutline("1. Open Users\n2. Invite someone\n   Enter their address.");

describe("adding written steps to a recording", () => {
  it("puts them after the selected step, in time order, with their own ids", () => {
    let draft = insertDraftStep(insertDraftStep(createTutorialRecordingDraft(), null), null);
    const [first, last] = draft.steps;
    draft = insertDraftOutline(insertDraftOutline(draft, steps, first!.id), steps, first!.id);
    expect(draft.steps.map(step => step.title).slice(1, 5)).toEqual(["Open Users", "Invite someone", "Open Users", "Invite someone"]);
    expect([draft.steps[0], draft.steps.at(-1)]).toEqual([first, last]);
    expect(new Set(draft.steps.map(step => step.id)).size).toBe(6);
    const times = draft.steps.map(step => step.atMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(draft.steps[2]).toMatchObject({ instruction: "Enter their address.", completion: "continue" });
  });

  it("starts an empty recording and keeps long text whole", () => {
    const long = "Read ".repeat(60).trim();
    const draft = insertDraftOutline(createTutorialRecordingDraft(), [{ title: long, instruction: "" }], null);
    expect(draft.steps[0]!.title).toHaveLength(160);
    expect(draft.steps[0]!.instruction).toBe(long);
  });

  it("can be saved and opened again", async () => {
    const draft = insertDraftOutline(createTutorialRecordingDraft(), steps, null);
    expect((await deserializeTutorialRecordingDraft(await serializeTutorialRecordingDraft(draft))).steps.map(step => step.title)).toEqual(["Open Users", "Invite someone"]);
  });
});
