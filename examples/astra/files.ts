import JSZip from "jszip";
import { handoff } from "./interpret";
import type { Lesson, Recording } from "./lesson";

export function download(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}

// Copy only the built runtime and its styles, never the live document or raw recording.
export function learnerHTML(lesson: Lesson) {
  const payload = JSON.stringify({ lesson }).replaceAll("<", "\\u003c");
  const theme = document.getElementById("theme")!.textContent;
  const runtime = document.getElementById("app")!.textContent;
  return new Blob([`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Tourkit · Project priority</title>
<style id="theme">${theme}</style></head><body><div id="root"></div>
<script type="application/json" id="lesson">${payload}</script><script id="app">${runtime}</script></body></html>`], {type: "text/html"});
}

export async function exchange(recording: Recording) {
  const decode = (url: string) => Uint8Array.from(atob(url.split(",")[1]), c => c.charCodeAt(0));
  const files = new JSZip();
  files.file("request.txt", handoff(recording));
  files.file("project.jpg", decode(recording.frame));
  if (recording.audio) {
    const type = recording.audio.split(";")[0].split("/")[1];
    const ext = type === "mp4" ? "m4a" : type === "mpeg" ? "mp3" : type;
    files.file("trainer." + ext, decode(recording.audio));
  }
  download(await files.generateAsync({type: "blob"}), "tourkit-astra.zip");
}
