import { describe, expect, it, vi } from "vitest";
import { createLatestStepNavigation } from "./step-navigation";

const flush = async () => { for (let index = 0; index < 8; index++) await Promise.resolve(); };

describe("latest step navigation", () => {
  it("serializes view restoration and coalesces rapid clicks to the latest selection", async () => {
    let finishFirst!: () => void;
    const busy = vi.fn();
    const visited: string[] = [];
    const ready: string[] = [];
    const navigation = createLatestStepNavigation(busy);
    navigation.request(async (signal, isCurrent) => {
      visited.push("first");
      await new Promise<void>((resolve) => { finishFirst = resolve; });
      expect(signal.aborted).toBe(true);
      if (isCurrent()) ready.push("first");
    });
    navigation.request(async () => { visited.push("second"); });
    navigation.request(async (_signal, isCurrent) => { visited.push("last"); if (isCurrent()) ready.push("last"); });
    expect(visited).toEqual(["first"]);
    finishFirst();
    await flush();
    expect(visited).toEqual(["first", "last"]);
    expect(ready).toEqual(["last"]);
    expect(busy.mock.calls).toEqual([[true], [false]]);
  });
  it("cancels pending work and stale readiness when the stage changes", async () => {
    let finish!: () => void;
    const ready = vi.fn();
    const navigation = createLatestStepNavigation(vi.fn());
    navigation.request(async (_signal, isCurrent) => { await new Promise<void>((resolve) => { finish = resolve; }); if (isCurrent()) ready(); });
    navigation.request(async () => { ready(); });
    navigation.cancel();
    finish(); await flush();
    expect(ready).not.toHaveBeenCalled();
  });
  it("recovers after navigation failure and reports only current errors", async () => {
    const failed = vi.fn();
    const ready = vi.fn();
    const navigation = createLatestStepNavigation(vi.fn(), failed);
    navigation.request(async () => { throw new Error("unavailable"); });
    await flush();
    expect(failed).toHaveBeenCalledOnce();
    navigation.request(async () => { ready(); });
    await flush();
    expect(ready).toHaveBeenCalledOnce();
  });
});
