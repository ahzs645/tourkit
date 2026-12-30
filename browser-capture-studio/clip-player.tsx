"use client";

import { useEffect, useEffectEvent, useRef, useState, type ReactElement, type Ref } from "react";
import { Captions, Pause, Play, SkipForward, Volume2, VolumeX } from "lucide-react";
import { CAPTURE_PLAYER_TEXT as TEXT } from "../browser-capture/translation";
import type { BrowserCaptureMedia } from "../browser-capture/types";
import { clockLabel } from "../shared/captions";

/** A video plays from memory. A data URL of this size cannot be searched through smoothly. */
export function useMediaUrl(media: Pick<BrowserCaptureMedia, "dataUrl" | "mime"> | undefined): string | undefined {
  const dataUrl = media?.dataUrl, mime = media?.mime;
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!dataUrl) return;
    const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    const next = URL.createObjectURL(new Blob([bytes], { type: mime }));
    setUrl(next);
    return () => { setUrl(undefined); URL.revokeObjectURL(next); };
  }, [dataUrl, mime]);
  return url;
}

/** Plays one part of a video, then hands over to the step. */
export function ClipPlayer({ media, url, startMs, endMs, say, takeFocus, onDone, videoRef }: {
  media: BrowserCaptureMedia;
  url: string | undefined;
  startMs: number;
  endMs: number;
  say: (text: string) => string;
  /** The button that led here is gone, so Play takes the focus. */
  takeFocus?: boolean;
  onDone: () => void;
  videoRef?: Ref<HTMLVideoElement>;
}): ReactElement {
  const video = useRef<HTMLVideoElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState(startMs);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (takeFocus) button.current?.focus({ preventScroll: true }); }, []);

  const follow = () => {
    const element = video.current;
    if (!element) return;
    const now = element.currentTime * 1_000;
    if (now >= endMs - 20 && !element.seeking) { element.pause(); onDone(); return; }
    setAt(Math.max(startMs, now));
  };
  const frame = useEffectEvent(follow);
  // Time updates come four times a second, which would let the next scene show before the pause.
  useEffect(() => {
    if (!playing) return;
    let request = requestAnimationFrame(function next() { frame(); request = requestAnimationFrame(next); });
    return () => cancelAnimationFrame(request);
  }, [playing]);

  const toggle = () => { const element = video.current!; if (element.paused) void element.play().catch(() => {}); else element.pause(); };
  const cue = captions ? media.captions?.find((item) => at >= item.startMs && at < item.endMs) : undefined;
  return <section className="tk-clip" aria-label={say(TEXT.video)}>
    <div className="tk-clip-screen" style={{ aspectRatio: `${media.width} / ${media.height}`, width: `min(100%, ${68 * media.width / media.height}vh)` }}>
      <video ref={(element) => { video.current = element; if (typeof videoRef === "function") videoRef(element); else if (videoRef) videoRef.current = element; }}
        src={url} playsInline preload="auto" muted={muted} tabIndex={-1} onClick={toggle}
        onLoadedMetadata={(event) => {
          event.currentTarget.currentTime = startMs / 1_000;
          // Browsers may hold back sound until the page is used; Play is there for that.
          void event.currentTarget.play().catch(() => {});
        }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={follow} onEnded={onDone} onError={() => { if (url) setFailed(true); }} />
      {!playing && !failed && <span className="tk-clip-play" aria-hidden="true"><Play size={30} fill="currentColor" /></span>}
      {cue && <p className="tk-clip-caption">{cue.text}</p>}
    </div>
    {failed && <p role="alert" className="tk-clip-error">{say(TEXT.unplayable)}</p>}
    <div className="tk-clip-controls">
      <button ref={button} type="button" className="tk-capture-button" aria-label={say(playing ? TEXT.pause : TEXT.play)} onClick={toggle} disabled={failed}>{playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button>
      <input type="range" min={startMs} max={endMs} step={100} value={at} aria-label={say(TEXT.position)} aria-valuetext={clockLabel(at - startMs)} disabled={failed}
        onChange={(event) => { const next = Number(event.target.value); setAt(next); video.current!.currentTime = Math.min(next, endMs - 40) / 1_000; }} />
      <span className="tk-clip-time">{clockLabel(at - startMs)} / {clockLabel(endMs - startMs)}</span>
      {media.captions && <button type="button" className="tk-capture-button" aria-pressed={captions} aria-label={say(TEXT.captions)} title={say(TEXT.captions)} onClick={() => setCaptions(!captions)}><Captions size={16} /></button>}
      <button type="button" className="tk-capture-button" aria-pressed={muted} aria-label={say(TEXT.mute)} title={say(TEXT.mute)} onClick={() => setMuted(!muted)}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
      <button type="button" className="tk-capture-button" onClick={onDone}><SkipForward size={16} /> {say(TEXT.skip)}</button>
    </div>
  </section>;
}
