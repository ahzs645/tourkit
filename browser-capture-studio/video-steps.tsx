"use client";

import { useEffect, useRef, useState, type ReactElement } from "react";
import { CircleHelp, FileText, Film, Upload, X } from "lucide-react";
import { MAX_VIDEO_BYTES, stepClip, type VideoStop } from "../browser-capture/media";
import type { BrowserCaptureMedia, BrowserCapturePackage, BrowserCaptureStep } from "../browser-capture/types";
import { MAX_TUTORIAL_SCREENSHOT_BYTES, type TutorialScreenshot } from "../core/screenshot";
import { clockLabel, parseCaptions, parseClock } from "../shared/captions";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";
import { Input } from "../ui/input";
import { CaptureDialog } from "./capture-dialog";
import { useMediaUrl } from "./clip-player";

const FRAME_WIDTH = 960;

function once(video: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    video.addEventListener(event, () => resolve(), { once: true });
    video.addEventListener("error", () => reject(new Error("This browser cannot play this video. Save it as MP4 (H.264) or WebM.")), { once: true });
  });
}

/** A video file, ready to go into a package. */
export async function readVideo(file: File): Promise<BrowserCaptureMedia> {
  if (file.type !== "video/mp4" && file.type !== "video/webm") throw new Error("Choose an MP4 or WebM video.");
  if (file.size > MAX_VIDEO_BYTES) throw new Error(`Choose a video under ${MAX_VIDEO_BYTES / 1024 / 1024} MB. A shorter or smaller copy also opens faster for learners.`);
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.preload = "auto"; video.muted = true;
    const ready = once(video, "loadedmetadata");
    video.src = url;
    await ready;
    // A recording made in a browser only knows its length once it has been read to the end.
    if (!Number.isFinite(video.duration)) { const found = once(video, "durationchange"); video.currentTime = Number.MAX_SAFE_INTEGER; await found; }
    if (!Number.isFinite(video.duration) || !video.videoWidth) throw new Error("This file has no picture or no known length.");
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("The video could not be read."));
      reader.readAsDataURL(new Blob([file], { type: file.type }));
    });
    return { id: `video-${crypto.randomUUID()}`, name: file.name.slice(0, 300), mime: file.type, dataUrl, durationMs: Math.round(video.duration * 1_000), width: video.videoWidth, height: video.videoHeight };
  } finally { URL.revokeObjectURL(url); }
}

/** The picture now on screen, small enough for a reading guide. */
function frameOf(video: HTMLVideoElement, alt: string): TutorialScreenshot | undefined {
  const scale = Math.min(1, FRAME_WIDTH / video.videoWidth, 4096 / video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale)); canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext("2d");
  if (!context || video.readyState < 2) return undefined;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/png");
  if (dataUrl.length * 0.75 > MAX_TUTORIAL_SCREENSHOT_BYTES) return undefined;
  return { dataUrl, width: canvas.width, height: canvas.height, alt, provenance: { engine: "import", capturedAt: new Date().toISOString() } };
}

interface Stop { id: number; atMs: number; kind: "question" | "note"; title: string; screenshot?: TutorialScreenshot }

/** Marks where a video stops, and what the learner does there. */
export function VideoSteps({ videos = [], title, onAdd, onClose }: {
  /** Videos the lesson already has. */
  videos?: readonly BrowserCaptureMedia[];
  title: string;
  onAdd: (media: BrowserCaptureMedia, stops: VideoStop[]) => void;
  onClose: () => void;
}): ReactElement {
  const [media, setMedia] = useState<BrowserCaptureMedia>();
  const [stops, setStops] = useState<Stop[]>([]);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const videoFile = useRef<HTMLInputElement>(null);
  const captionFile = useRef<HTMLInputElement>(null);
  const added = useRef<number>(undefined);
  const list = useRef<HTMLUListElement>(null);
  const url = useMediaUrl(media);
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(""); try { await work(); } catch (cause) { setError(cause instanceof Error ? cause.message : "This file could not be read."); } finally { setBusy(false); } };
  const seek = (ms: number) => { video.current!.pause(); video.current!.currentTime = ms / 1_000; };
  const taken = (ms: number) => stops.some((stop) => Math.abs(stop.atMs - ms) < 300);
  const stop = (kind: Stop["kind"]) => {
    const element = video.current!;
    element.pause();
    const atMs = Math.min(media!.durationMs, Math.round(element.currentTime * 1_000));
    if (atMs < 300) { setError("Play the video to the moment where it should stop."); return; }
    if (taken(atMs)) { setError("The video already stops here."); return; }
    const id = Math.max(0, ...stops.map((item) => item.id)) + 1;
    setError(""); added.current = id;
    setStops([...stops, { id, atMs, kind, title: `${kind === "question" ? "Question" : "Note"} at ${clockLabel(atMs)}`, screenshot: frameOf(element, `${media!.name} at ${clockLabel(atMs)}`) }].sort((a, b) => a.atMs - b.atMs));
  };
  // A new stop is named straight away.
  useEffect(() => {
    if (added.current === undefined) return;
    const input = list.current?.querySelector<HTMLInputElement>(`[data-stop="${added.current}"] input`);
    added.current = undefined; input?.focus(); input?.select();
  }, [stops]);

  return <CaptureDialog title={title} description="The video plays to each stop, then waits for the learner." wide onClose={onClose} footer={<>
    <Button onClick={onClose}>Cancel</Button>
    <Button variant="primary" disabled={!media || busy || stops.some((item) => !item.title.trim())} onClick={() => onAdd(media!, stops.map(({ atMs, kind, title: name, screenshot }) => ({
      atMs, ...(screenshot ? { screenshot } : {}),
      step: { title: name.trim(), instruction: "", ...(kind === "question" ? { answers: [{ label: "Right answer", right: true }, { label: "Another answer", right: false }] } : {}) },
    })))}>{stops.length ? `Add video with ${stops.length} ${stops.length === 1 ? "stop" : "stops"}` : "Add video"}</Button>
  </>}>
    <input ref={videoFile} type="file" accept="video/mp4,video/webm" className="tk-capture-visually-hidden" tabIndex={-1} aria-label="Video file" onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void run(async () => { setMedia(await readVideo(file)); setStops([]); }); }} />
    <input ref={captionFile} type="file" accept=".vtt,.srt,text/vtt" className="tk-capture-visually-hidden" tabIndex={-1} aria-label="Caption file" onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void run(async () => { const captions = parseCaptions(await file.text()); setMedia((current) => current && { ...current, captions }); }); }} />
    {error && <p role="alert" className="tk-capture-translation-error">{error}</p>}
    {!media ? <div className="tk-video-choose">
      <Film size={34} aria-hidden="true" />
      <p>MP4 or WebM, up to {MAX_VIDEO_BYTES / 1024 / 1024} MB. It is kept inside the lesson and never uploaded.</p>
      <Button variant="primary" disabled={busy} leftIcon={<Upload size={15} />} onClick={() => videoFile.current?.click()}>{busy ? "Reading…" : "Choose a video"}</Button>
      {videos.map((item) => <Button key={item.id} disabled={busy} onClick={() => setMedia(item)}>Use {item.name}</Button>)}
    </div> : <div className="tk-video-editor">
      <div>
        <video ref={video} src={url} controls playsInline preload="auto" aria-label={media.name} onTimeUpdate={(event) => setNow(event.currentTarget.currentTime * 1_000)} onSeeked={(event) => setNow(event.currentTarget.currentTime * 1_000)} />
        <div className="tk-video-actions">
          <Button size="sm" variant="primary" leftIcon={<CircleHelp size={14} />} onClick={() => stop("question")}>Ask a question at {clockLabel(now)}</Button>
          <Button size="sm" leftIcon={<FileText size={14} />} onClick={() => stop("note")}>Show a note at {clockLabel(now)}</Button>
          <Button size="sm" variant="ghost" leftIcon={<Upload size={14} />} onClick={() => captionFile.current?.click()}>{media.captions ? "Replace captions" : "Add captions"}</Button>
        </div>
      </div>
      <div>
        <h3>Stops</h3>
        {stops.length ? <ul ref={list}>{stops.map((item) => <li key={item.id} data-stop={item.id}>
          <button type="button" className="tk-video-time" title="Show this moment" onClick={() => seek(item.atMs)}>{clockLabel(item.atMs, true)}</button>
          <span className="tk-video-kind">{item.kind === "question" ? <CircleHelp size={14} role="img" aria-label="Question" /> : <FileText size={14} role="img" aria-label="Note" />}</span>
          <Input size="sm" value={item.title} maxLength={200} aria-label={`${item.kind === "question" ? "Question" : "Note"} at ${clockLabel(item.atMs)}`} onChange={(event) => setStops(stops.map((other) => other === item ? { ...item, title: event.target.value } : other))} />
          <IconButton aria-label={`Remove the stop at ${clockLabel(item.atMs)}`} icon={<X size={14} />} onClick={() => setStops(stops.filter((other) => other !== item))} />
        </li>)}</ul> : <p className="tk-capture-help">Play or drag to a moment, then ask a question or show a note. Answers and text are written in the step panel afterwards.</p>}
        {media.captions && <><h3>Transcript</h3>
          <ol className="tk-video-transcript">{media.captions.map((cue, index) => <li key={index}><button type="button" aria-current={now >= cue.startMs && now < cue.endMs ? "true" : undefined} onClick={() => seek(cue.endMs)} title="Go to the end of this line"><span>{clockLabel(cue.startMs)}</span>{cue.text}</button></li>)}</ol></>}
      </div>
    </div>}
  </CaptureDialog>;
}

function Moment({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (ms: number) => void }) {
  const [text, setText] = useState(clockLabel(value, true));
  const [shown, setShown] = useState(value);
  if (shown !== value) { setShown(value); setText(clockLabel(value, true)); }
  const save = () => {
    const ms = parseClock(text);
    if (ms === undefined || ms > max) setText(clockLabel(value, true));
    else if (ms !== value) onChange(ms);
  };
  return <label className="tk-capture-field">{label}<Input size="sm" value={text} inputMode="decimal" onChange={(event) => setText(event.target.value)} onBlur={save} onKeyDown={(event) => { if (event.key === "Enter") save(); }} /></label>;
}

/** The part of a video that plays before a step. */
export function ClipEditor({ capture, step, busy, patch, onChooseVideo }: {
  capture: BrowserCapturePackage;
  step: BrowserCaptureStep;
  busy: boolean;
  patch: (changes: Partial<BrowserCaptureStep>, group?: string) => void;
  onChooseVideo: (file: File) => void;
}): ReactElement {
  const file = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const current = stepClip(capture, step);
  const url = useMediaUrl(current?.media);
  const startMs = current?.clip.startMs, endMs = current?.clip.endMs;
  const show = (ms: number) => { if (video.current) video.current.currentTime = ms / 1_000; };
  const set = (next: { startMs?: number; endMs?: number }) => {
    const clip = { ...current!.clip, ...next };
    if (clip.endMs - clip.startMs < 300) { setError("The clip has to end after it starts."); return; }
    setError(""); patch({ clip }); show(next.startMs ?? next.endMs!);
  };
  const here = () => Math.min(current!.media.durationMs, Math.round(video.current!.currentTime * 1_000));
  return <div className="tk-capture-inspector-section">
    <div className="tk-capture-section-title">Video clip</div>
    {current ? <>
      <video ref={video} className="tk-video-small" src={url} controls playsInline preload="auto" aria-label={current.media.name} onLoadedMetadata={() => show(startMs!)} />
      <div className="tk-video-range">
        <Moment label="From" value={startMs!} max={current.media.durationMs} onChange={(ms) => set({ startMs: ms })} />
        <Moment label="To" value={endMs!} max={current.media.durationMs} onChange={(ms) => set({ endMs: ms })} />
        <Button size="sm" onClick={() => set({ startMs: here() })}>Start here</Button>
        <Button size="sm" onClick={() => set({ endMs: here() })}>End here</Button>
      </div>
      {error && <p role="alert" className="tk-capture-translation-error">{error}</p>}
      <p className="tk-capture-help">Plays first, then the learner does this step.</p>
      <Button size="sm" fullWidth onClick={() => patch({ clip: undefined })}>Remove clip</Button>
    </> : <>
      <p className="tk-capture-help">Play part of a video before this step.</p>
      <input ref={file} type="file" accept="video/mp4,video/webm" className="tk-capture-visually-hidden" tabIndex={-1} aria-label="Video for this step" onChange={(event) => { const chosen = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (chosen) onChooseVideo(chosen); }} />
      {capture.media?.map((item) => <Button key={item.id} size="sm" fullWidth onClick={() => patch({ clip: { mediaId: item.id, startMs: 0, endMs: item.durationMs } })}>Use {item.name}</Button>)}
      <Button size="sm" fullWidth disabled={busy} leftIcon={<Upload size={14} />} onClick={() => file.current?.click()}>Choose a video</Button>
    </>}
  </div>;
}
