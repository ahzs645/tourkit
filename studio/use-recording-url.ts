"use client";

import { useMemo, useSyncExternalStore } from "react";

/** Only a committed preview owns a URL. Each subscription releases its own
 * URL, including when React remounts a preview in development. */
function recordingUrlResource(blob: Blob | undefined) {
  let url: string | undefined;
  return {
    subscribe(notify: () => void) {
      if (!blob) return () => {};
      const active = URL.createObjectURL(blob);
      url = active;
      notify();
      return () => {
        URL.revokeObjectURL(active);
        if (url === active) url = undefined;
      };
    },
    read: () => url,
  };
}

export function useRecordingUrl(blob: Blob | undefined) {
  const resource = useMemo(() => recordingUrlResource(blob), [blob]);
  return useSyncExternalStore(resource.subscribe, resource.read, () => undefined);
}
