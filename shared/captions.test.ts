import { expect, it } from "vitest";
import { clockLabel, parseCaptions, parseClock } from "./captions";

it("reads and writes moments", () => {
  expect(["65", "1:05", "1:05.4", "0:01:05,400", "1:00:00"].map(parseClock)).toEqual([65_000, 65_000, 65_400, 65_400, 3_600_000]);
  expect(["", "soon", "1:2:3:4", "-5"].map(parseClock)).toEqual([undefined, undefined, undefined, undefined]);
  expect([clockLabel(65_400), clockLabel(65_400, true), clockLabel(3_605_000), clockLabel(59_960, true)]).toEqual(["1:05", "1:05.4", "1:00:05", "1:00.0"]);
});

it("reads WebVTT and SubRip captions as plain text", () => {
  expect(parseCaptions("\uFEFFWEBVTT\n\nNOTE a comment\n\nintro\n00:02.000 --> 00:04.000 align:start\n<v Ana>Choose a role &amp; <b>save</b>.\n\n00:00.000 --> 00:02.000\nOne\nTwo\n")).toEqual([
    { startMs: 0, endMs: 2_000, text: "One\nTwo" }, { startMs: 2_000, endMs: 4_000, text: "Choose a role & save." },
  ]);
  expect(parseCaptions("1\r\n00:00:01,500 --> 00:00:03,000\r\nHello\r\n\r\n2\r\n00:00:05,000 --> 00:00:04,000\r\nBackwards\r\n")).toEqual([{ startMs: 1_500, endMs: 3_000, text: "Hello" }]);
  expect(() => parseCaptions("WEBVTT\n\n")).toThrow(/No captions/);
});
