// @vitest-environment happy-dom
import { it, describe, expect, vi } from "vitest";
import { createCaptureStudioSample } from "../../browser-capture-studio/sample";
import { joinRecording, redactRecording } from "../../browser-capture-studio/recording-tools";
import { createTutorialServiceSimulator } from "../../simulation";
import { analyzeCapture, applyProposals } from "./analysis";
import { providerUrl, modelInventory, reviewWithModel, type ModelSettings } from "./provider";
import { commitRules, practiceState, ruleSchema } from "./rules";

const sample = createCaptureStudioSample;
describe("recording reconstruction", () => {
  it("keeps the original, links Cancel and binds the new result", () => {
    const original = sample();
    const initial = JSON.stringify(original);
    const analysis = analyzeCapture(original);
    expect(analyzeCapture(original, false).suggestions).toEqual([]);
    const result = applyProposals(
      original,
      analysis.suggestions.map((s) => s.change),
    );
    expect(result.steps[1]?.variable).toBe("project_name");
    expect(result.steps[1]?.links?.[0]?.stepId).toBe("open");
    expect(result.steps[3]?.bindings?.[0]?.template).toBe("{{project_name}}");
    expect(result.privacy.mode).toBe("unreviewed");
    expect(JSON.stringify(original)).toBe(initial);
    expect(analyzeCapture(result).suggestions).toHaveLength(0);
    expect(analysis.findings.some((f) => f.status === "Verified")).toBe(false);
  });
  it("repairs a stale target only with a unique match and recognizes required controls", () => {
    const source = JSON.parse(
      JSON.stringify(sample()).replaceAll('"data-sample":"name"', '"data-sample":"name","required":""'),
    );
    source.steps[0].target.nodeId = 888;
    const plan = analyzeCapture(source).suggestions.map((s) => s.change);
    const result = applyProposals(source, plan);
    expect(result.steps[0]?.target?.nodeId).toBe(11);
    expect(result.steps[1]?.condition?.operator).toBe("required");
    source.steps[0].target.label = "Missing";
    expect(analyzeCapture(source).suggestions.some((s) => s.change.kind === "target")).toBe(false);
  });
  it("detects a list and create pair, keeps the seed and exercises CRUD and reset", async () => {
    const source = sample();
    source.services = {
      fixtures: [
        { id: "list", request: { url: "/api/cities", method: "GET" }, response: { body: [{ id: 1, name: "Porto" }] } },
        { id: "add", request: { url: "/api/cities", method: "POST" }, response: { body: { id: 2, name: "Rome" } } },
      ],
    };
    const plan = analyzeCapture(source);
    expect(JSON.stringify(modelInventory(source, plan))).not.toMatch(/Porto|Rome/);
    const rebuilt = applyProposals(
      source,
      plan.suggestions.map((s) => s.change),
    );
    expect(rebuilt.services?.fixtures).toHaveLength(0);
    const simulation = createTutorialServiceSimulator({ origin: "https://demo.invalid", ...rebuilt.services });
    expect(simulation.snapshot().cities).toHaveLength(1);
    await simulation.fetch("/api/cities", { method: "POST", body: JSON.stringify({ name: "Lima" }) });
    expect(simulation.snapshot().cities).toHaveLength(2);
    simulation.reset();
    expect(simulation.snapshot().cities).toEqual([{ id: 1, name: "Porto" }]);
    expect(source.services.fixtures).toHaveLength(2);
    source.services.fixtures![1]!.response.status = 403;
    expect(analyzeCapture(source).suggestions.some((s) => s.change.kind === "collection")).toBe(false);
    expect(() =>
      applyProposals(
        source,
        plan.suggestions.map((s) => s.change),
      ),
    ).toThrow(/successful list/);
  });
  it("rejects invented controls, dangling dependencies, scripts and unsafe rules", () => {
    const capture = sample();
    for (const change of [
      { kind: "target", step: 1, node: 9999 },
      { kind: "name", step: 3, variable: "bad" },
      { kind: "check", step: 2, operator: "required", variable: "unknown", message: "Required" },
      { kind: "bind", step: 4, node: 31, template: "{{unknown}}" },
      { kind: "script", step: 1, js: "return true" },
      { kind: "name", step: 2, variable: "title", onclick: "unsafe" },
      { kind: "adapter", step: 1, rule: { kind: "image", node: 11, asset: "bad" } },
      { kind: "collection", step: 1, name: "unseen", path: "/api/missing", required: [] },
    ])
      expect(() => applyProposals(capture, [change])).toThrow();
    for (const rule of [
      { kind: "upload", node: 5, variable: "test", files: [{ name: "../bad.txt", content: "x" }] },
      { kind: "download", node: 5, file: { name: "page.html", content: "bad" } },
      { kind: "hotspot", node: 5, x: 0.8, y: 0, width: 0.5, height: 1, destination: "open", label: "Test" },
      { kind: "stream", node: 3, messages: ["oops"], intervalMs: 0 },
    ])
      expect(ruleSchema.safeParse(rule).success).toBe(false);
  });
  it("remaps visual targets on join and removes the asset during redaction", () => {
    const take = sample();
    take.assets = [{ id: "poster", url: "urn:poster", mime: "image/png", dataUrl: "data:image/png;base64,AAAA" }];
    take.steps[0]!.rules = [
      { kind: "image", node: 110, asset: "poster" },
      { kind: "hotspot", node: 110, x: 0, y: 0, width: 1, height: 1, label: "Open", destination: "name" },
    ];
    const joined = joinRecording(sample(), take);
    expect(joined.steps[4]?.rules).toMatchObject([{ asset: joined.assets?.[0]?.id }, { destination: joined.steps[5]?.id }]);
    const replaced = joinRecording(sample(), take, { id: "open", from: "open" });
    expect(replaced.steps[0]?.rules).toMatchObject([{ kind: "image" }]);
    const clean = redactRecording(joined, "Northstar");
    expect(clean.assets).toHaveLength(0);
    expect(clean.steps[4]?.rules).toHaveLength(1);
  });
  it("commits records and arithmetic atomically, including updates and deletion", () => {
    const state = practiceState();
    state.variables.set("qty", "2");
    const compute = {
      kind: "calculate",
      variable: "total",
      left: "qty",
      right: 2.5,
      operator: "multiply",
      decimals: 2,
    } as const;
    const write = { kind: "put", collection: "orders", key: "item", value: "${{total}}" } as const;
    commitRules([compute, write], state);
    expect(state.tables.get("orders")?.get("item")).toBe("$5.00");
    state.variables.set("qty", "4");
    expect(() => commitRules([compute, write, { ...compute, operator: "divide", right: 0 }], state)).toThrow(/zero/);
    expect(state.variables.get("total")).toBe("5.00");
    expect(state.tables.get("orders")?.get("item")).toBe("$5.00");
    commitRules([compute, write], state);
    expect(state.tables.get("orders")?.get("item")).toBe("$10.00");
    commitRules([{ kind: "remove", collection: "orders", key: "item" }], state);
    expect(state.tables.get("orders")?.size).toBe(0);
  });
});

const settings: ModelSettings = { provider: "openai", model: "model", endpoint: "", key: "temporary-key" };
const reply = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }));
describe("model boundary", () => {
  it("sends an inventory, retries invalid output and can add a validated rule", async () => {
    const capture = sample();
    const responses = [
      "not JSON",
      JSON.stringify({ accept: "all", add: [{ kind: "target", step: 1, node: 22222 }] }),
      JSON.stringify({
        accept: "all",
        add: [{ kind: "check", step: 3, variable: "project_name", operator: "required", message: "Add a name." }],
      }),
    ];
    const fetcher = vi.fn(async (url: URL | RequestInfo, init?: RequestInit) => {
      expect(String(url)).toBe("https://api.openai.com/v1/chat/completions");
      expect(init).toMatchObject({
        redirect: "error",
        credentials: "omit",
        headers: { Authorization: "Bearer temporary-key" },
      });
      expect(init?.body).not.toMatch(/temporary-key|Launch plan|Northstar|example.invalid|childNodes|22222/);
      return reply(responses.shift()!);
    });
    const review = await reviewWithModel(capture, analyzeCapture(capture), settings, fetcher);
    expect(review.attempts).toBe(3);
    const result = applyProposals(
      capture,
      review.suggestions.map((s) => s.change),
    );
    expect(result.steps[2]?.condition?.message).toBe("Add a name.");
    expect(JSON.stringify(result)).not.toContain("temporary-key");
  });
  it("accepts an Ollama response and a subset of original proposals", async () => {
    const capture = sample(),
      analysis = analyzeCapture(capture);
    const fetcher = vi.fn(async (_url: URL | RequestInfo, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toMatchObject({ format: "json", stream: false });
      return new Response(JSON.stringify({ message: { content: '{"accept":[],"add":[]}' } }));
    });
    expect(
      (
        await reviewWithModel(
          capture,
          analysis,
          { provider: "ollama", endpoint: "http://127.0.0.1:11434/api/chat", model: "local" },
          fetcher,
        )
      ).suggestions,
    ).toEqual([]);
  });
  it("stops after three bad plans and never mutates the lesson", async () => {
    const capture = sample(),
      before = JSON.stringify(capture);
    const fetcher = vi.fn(async () => reply('{"accept":"all","add":[{"kind":"eval","script":"script"}]}'));
    await expect(reviewWithModel(capture, analyzeCapture(capture), settings, fetcher)).rejects.toThrow(/three/);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(capture)).toBe(before);
  });
  it("honors cancellation and rejects insecure endpoints and unbounded responses", async () => {
    for (const endpoint of [
      "http://remote.example/",
      "https://example.org/?key=foo",
      "https://a:b@example.org/",
      "file:///demo",
    ])
      expect(() => providerUrl({ ...settings, provider: "compatible", endpoint })).toThrow();
    const capture = sample(),
      analysis = analyzeCapture(capture);
    const fetcher = vi.fn(async () => reply("a".repeat(130000)));
    await expect(
      reviewWithModel(capture, analysis, { ...settings, signal: AbortSignal.abort() }, fetcher),
    ).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
    await expect(reviewWithModel(capture, analysis, settings, fetcher)).rejects.toThrow(/too large/);
  });
});
