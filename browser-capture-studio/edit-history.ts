"use client";

import { useRef, useState } from "react";
import type { BrowserCapturePackage } from "../browser-capture/types";

const maxEdits = 50;
const mergeDelay = 750;

export function useCaptureEditHistory(initial: () => BrowserCapturePackage | null, onChange?: (capture: BrowserCapturePackage) => void) {
  const [capture, setCapture] = useState(initial);
  const current = useRef(capture);
  const past = useRef<BrowserCapturePackage[]>([]);
  const future = useRef<BrowserCapturePackage[]>([]);
  const lastEdit = useRef<{ group?: string; at: number } | null>(null);
  const publish = (next: BrowserCapturePackage) => {
    current.current = next;
    setCapture(next);
    onChange?.(next);
  };
  function change(next: BrowserCapturePackage, group?: string) {
    const before = current.current;
    if (before === next) return;
    const at = Date.now();
    const merge = group && lastEdit.current?.group === group && at - lastEdit.current.at < mergeDelay;
    if (before && !merge) past.current = [...past.current, before].slice(-maxEdits);
    future.current = [];
    lastEdit.current = { group, at };
    publish(next);
  }
  /** Open another capture. The caller decides whether that counts as an edit. */
  function reset(next: BrowserCapturePackage) {
    past.current = [];
    future.current = [];
    lastEdit.current = null;
    current.current = next;
    setCapture(next);
  }
  function travel(direction: "undo" | "redo") {
    const [from, to] = direction === "undo" ? [past, future] : [future, past];
    const prior = from.current.pop();
    if (!prior || !current.current) return false;
    to.current.push(current.current);
    lastEdit.current = null;
    publish({ ...prior, updatedAt: new Date().toISOString() });
    return true;
  }
  return { capture, current, change, reset, travel, canUndo: !!past.current.length, canRedo: !!future.current.length };
}
