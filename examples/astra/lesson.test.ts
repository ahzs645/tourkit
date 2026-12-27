import { describe, expect, it, vi } from "vitest";
import { localRule, openProject, recordingSchema, replay, sample, selectPriority, trySave, validateRule } from "./lesson";
import { interpret } from "./interpret";

const { demo, rule } = sample;
const jpeg = "data:image/jpeg;base64," + "a".repeat(100);
const recording = { demo, frame: jpeg, notes: rule.evidence };
const response = (result: unknown) => Response.json({
  status: "completed", output: [{type: "reasoning"}, { type: "message", content: [{type:"output_text",text:JSON.stringify(result)}] }],
});
describe("Project priority training", () => {
  it("follows the recording clock and grades the saved outcome", () => {
    expect(replay(demo, 0).draft.name).toBe("");
    expect(replay(demo, demo.namedAt).draft.priority).toBe("medium");
    expect(replay(demo, demo.selectedAt).draft.priority).toBe("high");
    expect(replay(demo, demo.savedAt).projects[0].name).toBe(demo.project);
    const initial = openProject(rule.project);
    for (const p of ["low", "medium"] as const) {
      const wrong = selectPriority(initial, p);
      expect(trySave(wrong, rule)).toEqual({state: wrong, error: rule.feedback[p]});
      expect(wrong.projects).toHaveLength(0);
    }
    expect(trySave(selectPriority(openProject("Wrong"), "high"), rule).error).toContain(rule.project);
    expect(trySave(selectPriority(initial, "high"), rule).state.projects).toHaveLength(1);
  });

  it("uses a different priority policy without hardcoded answers", () => {
    const changed = localRule({...demo, priority:"low"}, "high", "High by default, Low for enterprise.");
    expect(changed.feedback.high).toContain("High is the usual");
    expect(trySave(selectPriority(openProject(changed.project), "low"), changed).error).toBe("");
    expect(() => localRule(demo, "high", rule.evidence)).toThrow();
  });

  it("rejects unclear, mismatched, invented or executable policy data", () => {
    for (const patch of [
      {status:"unclear"}, {enterprise:"low"}, {standard:"high"}, {customer:"Atlas Freight"},
      {assessmentCustomer:rule.customer}, {evidence:"All projects are urgent"}, {action:"projects.save"},
    ]) expect(() => validateRule(demo, {...rule, ...patch}, recording.notes)).toThrow();
  });

  it("sends one bounded multimodal request using the recorded evidence", async () => {
    const audio = "data:audio/webm;base64," + "z".repeat(100);
    const request = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => response(rule));
    await expect(interpret({...recording, audio, notes:""}, "test-key", request)).resolves.toEqual(rule);
    expect(request).toHaveBeenCalledTimes(1);
    const [url, init] = request.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(init?.headers).toMatchObject({Authorization:"Bearer test-key"});
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({model:"gpt-6.3-astra", store:false, text:{format:{strict:true, type:"json_schema"}}});
    const [actions, frame, clip] = body.input[0].content;
    expect(JSON.parse(actions.text).edits.at(-1).atMs).toEqual(demo.savedAt);
    expect(frame.image_url).toBe(jpeg);
    expect(clip).toEqual({type:"input_audio",audio_url:audio});
    expect(actions.text).not.toContain(rule.evidence);
  });

  it("never follows URLs or turns failed analysis into an example", async () => {
    expect(recordingSchema.safeParse({...recording, frame:"https://example.org/img"}).success).toBe(false);
    expect(recordingSchema.safeParse({...recording, notes:""}).success).toBe(false);
    await expect(interpret(recording, "key", async () => response({...rule, standard:"high"}))).rejects.toThrow("enterprise");
    await expect(interpret(recording, "key", async () => new Response("secret", { status: 403 }))).rejects.toThrow("403");
    await expect(interpret(recording, "key", async () => Response.json({status:"incomplete", output:[]}))).rejects.toThrow("could not");
  });
});
