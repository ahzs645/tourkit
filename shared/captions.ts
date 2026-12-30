/** Moments in a video, and the captions that go with them. */
export interface CaptionCue { startMs: number; endMs: number; text: string }

/** "1:05", or "1:05.4" where tenths matter. */
export function clockLabel(ms: number, tenths = false): string {
  const total = tenths ? Math.round(ms / 100) / 10 : Math.floor(ms / 1_000);
  const hours = Math.floor(total / 3_600), minutes = Math.floor(total % 3_600 / 60), seconds = total % 60;
  const shown = tenths ? seconds.toFixed(1).padStart(4, "0") : String(seconds).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${shown}` : `${minutes}:${shown}`;
}

/** Reads "65", "1:05", "1:05.4" and "0:01:05,400". */
export function parseClock(text: string): number | undefined {
  const match = /^\s*(?:(?:(\d{1,3}):)?(\d{1,3}):)?(\d{1,5}(?:[.,]\d{1,3})?)\s*$/.exec(text);
  return match ? Math.round((Number(match[1] ?? 0) * 3_600 + Number(match[2] ?? 0) * 60 + Number(match[3]!.replace(",", "."))) * 1_000) : undefined;
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&nbsp;": " ", "&lrm;": "\u200e", "&rlm;": "\u200f" };

/** Captions from a WebVTT or SubRip file, as plain text. */
export function parseCaptions(file: string): CaptionCue[] {
  const cues: CaptionCue[] = [];
  for (const block of file.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const lines = block.split("\n");
    const at = lines.findIndex((line) => line.includes("-->"));
    if (at < 0) continue;
    const [from, rest = ""] = lines[at]!.split("-->");
    const startMs = parseClock(from!), endMs = parseClock(rest.trim().split(/\s+/)[0]!);
    const text = lines.slice(at + 1).join("\n").replace(/<[^>]*>/g, "").replace(/&(?:amp|lt|gt|nbsp|lrm|rlm);/g, (entity) => ENTITIES[entity]!).trim();
    if (startMs !== undefined && endMs !== undefined && endMs > startMs && text) cues.push({ startMs, endMs, text });
  }
  if (!cues.length) throw new Error("No captions were found in this file. Choose a .vtt or .srt file.");
  return cues.sort((a, b) => a.startMs - b.startMs);
}
