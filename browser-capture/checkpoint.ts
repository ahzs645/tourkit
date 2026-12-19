import type { BrowserCaptureEvent, BrowserCaptureStep } from "./types";

/**
 * rrweb pauses BEFORE events at the seek timestamp. The recorder timestamps
 * actions at their full snapshot, sometimes in the same millisecond as the
 * mutation caused by the click. Resolve an inclusive event boundary first.
 */
export function checkpointIndex(events: BrowserCaptureEvent[], atMs: number, step?: BrowserCaptureStep): number {
  const time = events[0]!.timestamp + atMs;
  let end = events.findLastIndex(event => event.timestamp <= time);
  if (step) {
    // New recordings can disambiguate multiple snapshots at the same instant.
    if (step.snapshotIndex !== undefined) return step.snapshotIndex;
    for (let i = end; i >= 0 && events[i]!.timestamp === time; i--) {
      if (events[i]!.type === 2) return i;
    }
  }
  if (!events.slice(0, end + 1).some(event => event.type === 2)) end = events.findIndex(event => event.type === 2);
  return end;
}

export function checkpointEvents(events: BrowserCaptureEvent[], end: number, viewport: { width: number; height: number }) {
  let start = end;
  while (start > 0 && events[start]!.type !== 2) start--;
  let metaIndex = start - 1;
  while (metaIndex >= 0 && events[metaIndex]!.type !== 4) metaIndex--;
  const first = events[start]!.timestamp;
  const meta = events[metaIndex] ?? { type: 4, data: { href: "about:blank", width: viewport.width, height: viewport.height } };
  // A later checkout's Meta may already be queued without its full snapshot.
  // Do not let rrweb discard the state we just selected. Work on shallow
  // copies because rrweb attaches scheduling metadata to the event objects.
  const timeline: BrowserCaptureEvent[] = [{ ...meta, timestamp: first }];
  for (let i = start; i <= end; i++) {
    if (events[i]!.type !== 4) timeline.push({ ...events[i]! });
  }
  const offset = events[end]!.timestamp - first + 1;
  timeline.push({ type: 5, timestamp: first + offset + 1, data: { tag: "tourkit-end", payload: null } });
  return { timeline, offset };
}
