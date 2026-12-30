import { collectTexts, mapFields, matchLanguage, translateWith, type TutorialStrings, type TutorialText, type TutorialTextMapper } from "../core/translation";
import { DEFAULT_TUTORIAL_PLAYER_LABELS, type TutorialPlayerLabels } from "../player/types";
import { NOT_QUITE, UNAVAILABLE_CONTROL, WRONG_ANSWER, WRONG_VALUE } from "./messages";
import { questionAnswers, syncScenes } from "./scene";
import type { BrowserCapturePackage, BrowserCaptureStep } from "./types";

/** The language of a lesson that does not name one. */
export const DEFAULT_CAPTURE_LANGUAGE = "en";

const LABELS: (keyof TutorialPlayerLabels)[] = ["practice", "autoplay", "progress", "previous", "next", "finish", "pause", "retry", "watchPacing", "readingTime", "completeTitle", "practiceAgain", "chooseAnswer", "showMe", "score"];

/** Everything the capture player says itself. A language translates these with the lesson. */
export const CAPTURE_PLAYER_TEXT = {
  reset: "Reset",
  language: "Language",
  step: "tutorial step {current}",
  kind: "Tourkit · Interactive tutorial",
  footer: "Captured interface · Interactions follow the recorded workflow",
  screenshot: "View recorded screenshot",
  screenshotNote: "Recorded appearance. This image may show the result after the action.",
  video: "Video",
  play: "Play",
  pause: "Pause",
  position: "Position",
  captions: "Captions",
  mute: "Mute",
  skip: "Skip to the step",
  again: "Watch the clip again",
  unplayable: "This browser cannot play the video. Skip to the step to go on.",
  files: "Practice files",
  download: "Download {name}",
  saveResults: "Save my results",
  resultsNote: "The file holds your answers and the steps you took. Your name and what you typed are not in it.",
} as const;

function mapStep(step: BrowserCaptureStep, change: (text: string) => string): BrowserCaptureStep {
  const target = <T extends { target?: BrowserCaptureStep["target"] }>(item: T): T => item.target ? { ...item, target: mapFields(item.target, ["label"], change) } : item;
  return {
    ...mapFields(step, ["title", "instruction"], change),
    ...(step.scene?.answers ? {
      scene: { ...step.scene, answers: step.scene.answers.map((answer) => mapFields(answer, ["label"], change)) },
      ...(step.target ? { target: target(step).target } : {}), ...(step.links ? { links: step.links.map(target) } : {}),
    } : {}),
    ...(step.condition ? { condition: mapFields(step.condition, ["message"], change) } : {}),
    ...(step.screenshot ? { screenshot: mapFields(step.screenshot, ["alt", "caption"], change) } : {}),
    ...(step.screenshotGuide?.hotspots ? { screenshotGuide: { ...step.screenshotGuide, hotspots: step.screenshotGuide.hotspots.map((item) => mapFields(item, ["label"], change)) } } : {}),
  };
}

const mapCaptureText = (capture: BrowserCapturePackage, change: TutorialTextMapper): BrowserCapturePackage =>
  ({ ...mapFields(capture, ["title"], (text) => change(text)),
    ...(capture.media ? { media: capture.media.map((item) => item.captions ? { ...item, captions: item.captions.map((cue) => mapFields(cue, ["text"], (text) => change(text))) } : item) } : {}), steps: capture.steps.map((step) => mapStep(step, (text) => change(text, step.id))) });

/** Every text a learner reads, once each: the lesson's own, then the player's. The recorded page is not listed; it stays as it was recorded. */
export function captureTexts(capture: BrowserCapturePackage): TutorialText[] {
  const steps = capture.steps.filter((step) => !step.disabled);
  return collectTexts((change) => {
    mapCaptureText({ ...capture, steps }, change);
    for (const text of capturePlayerTexts({ ...capture, steps })) change(text);
  });
}

function capturePlayerTexts({ steps, resultsFile }: Pick<BrowserCapturePackage, "steps" | "resultsFile">): string[] {
  const { files, download, saveResults, resultsNote, screenshot, screenshotNote, video, play, pause, position, captions, mute, skip, again, unplayable, ...always } = CAPTURE_PLAYER_TEXT;
  const used = (test: boolean, ...texts: string[]) => test ? texts : [];
  const scored = steps.some((step) => step.scored || questionAnswers(step).length);
  return [
    ...LABELS.filter((key) => scored || !["chooseAnswer", "showMe", "score"].includes(key)).map((key) => DEFAULT_TUTORIAL_PLAYER_LABELS[key]), ...Object.values(always),
    ...used(steps.some((step) => step.action !== "continue"), NOT_QUITE, UNAVAILABLE_CONTROL, WRONG_ANSWER),
    ...used(steps.some((step) => step.condition && !step.condition.message), WRONG_VALUE),
    ...used(steps.some((step) => step.clip), video, play, pause, position, captions, mute, skip, again, unplayable),
    ...used(steps.some((step) => step.screenshot && !step.clip), screenshot, screenshotNote),
    ...used(steps.some((step) => step.rules?.some((rule) => rule.kind === "download" || rule.kind === "put")), files, download),
    ...used(Boolean(resultsFile), saveResults, resultsNote),
  ];
}

/** What is translated in one language, if the lesson has it. */
export const captureStrings = (capture: BrowserCapturePackage, language?: string) => capture.translations?.find((item) => item.language === language)?.strings;

/** The languages a learner can choose between. The first is the one the lesson was written in. */
export const captureLanguages = (capture: BrowserCapturePackage): string[] =>
  [capture.language ?? DEFAULT_CAPTURE_LANGUAGE, ...(capture.translations ?? []).map((item) => item.language)];

/** The language to open a lesson in, given what the learner reads, for example `navigator.languages`. */
export const preferredCaptureLanguage = (capture: BrowserCapturePackage, wanted: readonly string[]): string =>
  matchLanguage(captureLanguages(capture), wanted) ?? captureLanguages(capture)[0]!;

/** The lesson in one language, without the others. Written screens are redrawn; recorded ones stay as they were. */
export function translateBrowserCapture(capture: BrowserCapturePackage, language: string): BrowserCapturePackage {
  const strings = captureStrings(capture, language);
  if (!strings) return capture;
  const { translations: _others, ...lesson } = capture;
  return syncScenes({ ...mapCaptureText(lesson, translateWith(strings)), language });
}

/** The part of a translation that the player says itself, for an export without the rest. */
export function capturePlayerStrings(capture: BrowserCapturePackage, language: string): TutorialStrings | undefined {
  const strings = captureStrings(capture, language);
  return strings && Object.fromEntries(capturePlayerTexts(capture).flatMap((text) => strings[text] ? [[text, strings[text]]] : []));
}

/** The player's own words, given a translation. */
export function capturePlayerWords(strings: TutorialStrings = {}): { labels: TutorialPlayerLabels; say: (text: string) => string } {
  const say = translateWith(strings);
  return { labels: mapFields(DEFAULT_TUTORIAL_PLAYER_LABELS, LABELS, say), say };
}
