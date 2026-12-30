// @vitest-environment happy-dom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StepCard, StepCompleteCard, stepCardHeading, type StepCardProps } from "./step-card";
import { DEFAULT_TUTORIAL_PLAYER_LABELS as labels } from "./types";

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const show = (element: ReactElement) => act(async () => root.render(element));
const card = (props: Partial<StepCardProps>) => show(<StepCard labels={labels} heading="Practice · 1 of 2" title="Open it" body="Press New." {...props} />);
const buttons = () => [...container.querySelectorAll("button")];
const press = vi.fn();

it("names the mode and the progress, and drops whichever is missing", () => {
  const progress = { current: 2, total: 5 };
  expect(stepCardHeading(labels, "practice", progress)).toBe("Practice · 2 of 5");
  expect(stepCardHeading(labels, "autoplay", null)).toBe("Watch");
  expect(stepCardHeading({ ...labels, practice: "", progress: "{current}/{total}" }, "practice", progress)).toBe("2/5");
});

it("orders the controls Previous, Pause or Watch, Next, with the same names in every player", async () => {
  await card({ controls: { previous: { onPress: press }, playback: { action: "watch", onPress: press }, next: { onPress: press } } });
  expect(buttons().map((button) => button.getAttribute("aria-label"))).toEqual(["Previous tutorial step", "Watch demonstration", "Next tutorial step"]);
  await card({ controls: { previous: { onPress: press }, playback: { action: "pause", onPress: press }, next: { onPress: press, finish: true } } });
  expect(buttons().map((button) => button.getAttribute("aria-label"))).toEqual(["Previous tutorial step", "Pause tutorial", "Finish tutorial"]);
  expect(buttons().map((button) => button.textContent)).toEqual(["", "Pause", "Finish"]);
});

it("draws no control it was not given", async () => {
  await card({});
  expect(buttons()).toEqual([]);
  await card({ controls: { previous: { onPress: press } } });
  expect(buttons().map((button) => button.textContent)).toEqual(["Back"]);
});

it("lets a translated label name its control, and keeps a name when the mode is blank", async () => {
  await card({
    labels: { ...labels, next: "Weiter", autoplay: "" },
    controls: { previous: { onPress: press }, playback: { action: "watch", onPress: press }, next: { onPress: press } },
  });
  const [, watch, next] = buttons();
  expect(next.getAttribute("aria-label")).toBe("Weiter");
  expect(watch.textContent).toBe("Watch");
  expect(watch.getAttribute("aria-label")).toBe("Watch demonstration");
});

it("presses through, and not while disabled", async () => {
  const next = vi.fn(), previous = vi.fn();
  await card({ controls: { previous: { onPress: previous, disabled: true }, next: { onPress: next } } });
  await act(async () => buttons().forEach((button) => button.click()));
  expect(next).toHaveBeenCalledTimes(1);
  expect(previous).not.toHaveBeenCalled();
});

it("keeps the notice but hides the instructions while the control is unavailable", async () => {
  await card({ textHidden: true, notice: <p>Bring it back</p>, reference: <p>Legend</p> });
  expect(container.querySelector("h2")!.style.display).toBe("none");
  expect(container.textContent).toContain("Bring it back");
  expect(container.textContent).toContain("Legend");
});

it("offers Practice again when the lesson is done", async () => {
  const again = vi.fn();
  await show(<StepCompleteCard labels={{ ...labels, practiceAgain: "Nochmal" }} onPracticeAgain={again} />);
  expect(container.querySelector("h2")!.textContent).toBe(labels.completeTitle);
  await act(async () => buttons()[0].click());
  expect(buttons()[0].textContent).toBe("Nochmal");
  expect(again).toHaveBeenCalledTimes(1);
});

it("takes every colour of the card from the shared tokens", async () => {
  await card({ stop: { onPress: press }, controls: { previous: { onPress: press }, next: { onPress: press } } });
  for (const element of container.querySelectorAll<HTMLElement>("section, button, h2, p")) {
    for (const value of [element.style.background, element.style.color]) expect(value).toMatch(/^$|^inherit$|^var\(--tourkit-/);
  }
});
