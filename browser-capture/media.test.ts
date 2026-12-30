import { expect, it } from "vitest";
import { insertVideoSteps, stepClip, withoutUnusedMedia } from "./media";
import { createWrittenLesson, emptyLesson } from "./scene";
import { captureTexts, translateBrowserCapture } from "./translation";
import type { BrowserCaptureMedia, BrowserCapturePackage } from "./types";
import { parseBrowserCapture } from "./validation";

const media: BrowserCaptureMedia = { id: "video-1", name: "tour.webm", mime: "video/webm", dataUrl: "data:video/webm;base64,AAAA", durationMs: 6_000, width: 480, height: 270, captions: [{ startMs: 0, endMs: 2_000, text: "Open Users" }] };
const question = { title: "Which screen?", instruction: "", answers: [{ label: "Users", right: true }, { label: "Pages", right: false }] };
const clips = (capture: BrowserCapturePackage) => capture.steps.map((step) => step.clip && [step.clip.startMs, step.clip.endMs]);

it("plays a video from stop to stop, and then to its end", () => {
  const { capture, firstId } = insertVideoSteps(emptyLesson("Tour"), media, [{ atMs: 4_000, step: { title: "Note", instruction: "" } }, { atMs: 2_000, step: question }]);
  expect(parseBrowserCapture(capture)).toEqual(capture);
  expect(capture.steps.map((step) => step.title)).toEqual(["Which screen?", "Note", "End of the video"]);
  expect(clips(capture)).toEqual([[0, 2_000], [2_000, 4_000], [4_000, 6_000]]);
  expect(capture.steps[0]!.id).toBe(firstId);
  expect(stepClip(capture, capture.steps[1])?.media).toBe(media);
  expect(capture.privacy.mode).toBe("unreviewed");
  // Half a second left over is not worth another step.
  expect(clips(insertVideoSteps(emptyLesson("Tour"), media, [{ atMs: 5_500, step: question }]).capture)).toEqual([[0, 5_500]]);
  expect(clips(insertVideoSteps(emptyLesson("Tour"), media, []).capture)).toEqual([[0, 6_000]]);
  expect(() => insertVideoSteps(emptyLesson("Tour"), media, [{ atMs: 2_000, step: question }, { atMs: 2_000, step: question }])).toThrow(/own moment/);
});

it("adds a video to a lesson that has one, and publishes only what plays", () => {
  const first = insertVideoSteps(createWrittenLesson({ title: "Written", steps: [{ title: "Read", instruction: "" }], problems: [] }), media, [{ atMs: 2_000, step: question }]);
  const twice = insertVideoSteps(first.capture, media, [], first.firstId).capture;
  expect(twice.media).toHaveLength(1);
  expect(clips(twice)[0]).toBeUndefined();
  expect(withoutUnusedMedia(twice)).toBe(twice);
  const bare = { ...twice, steps: twice.steps.map(({ clip: _clip, ...step }) => step) };
  expect(withoutUnusedMedia(bare)).not.toHaveProperty("media");
});

it("refuses clips that cannot play and videos that are not embedded", () => {
  const { capture } = insertVideoSteps(emptyLesson("Tour"), media, []);
  const withClip = (clip: object) => ({ ...capture, steps: capture.steps.map((step) => ({ ...step, clip: { ...step.clip, ...clip } })) });
  expect(() => parseBrowserCapture(withClip({ mediaId: "other" }))).toThrow(/not in the package/);
  expect(() => parseBrowserCapture(withClip({ endMs: 0 }))).toThrow(/end after it starts/);
  expect(() => parseBrowserCapture(withClip({ startMs: 6_000, endMs: 7_000 }))).toThrow(/within its video/);
  expect(() => parseBrowserCapture({ ...capture, media: [{ ...media, dataUrl: "https://example.com/a.webm" }] })).toThrow();
  expect(() => parseBrowserCapture({ ...capture, media: [{ ...media, mime: "video/mp4" }] })).toThrow(/does not match/);
});

it("translates captions with the rest of the lesson", () => {
  const { capture } = insertVideoSteps(emptyLesson("Tour"), media, []);
  expect(captureTexts(capture).map((item) => item.text)).toEqual(expect.arrayContaining(["Open Users", "Skip to the step"]));
  const french = translateBrowserCapture({ ...capture, translations: [{ language: "fr", strings: { "Open Users": "Ouvrir Utilisateurs" } }] }, "fr");
  expect(french.media![0]!.captions![0]!.text).toBe("Ouvrir Utilisateurs");
});

it("writes a question whose wrong answers say nothing", () => {
  const lesson = createWrittenLesson({ title: "Quiz", steps: [question], problems: [] });
  expect(parseBrowserCapture(lesson).steps).toHaveLength(1);
});
