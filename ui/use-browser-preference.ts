"use client";

import { useState, useSyncExternalStore } from "react";

const subscribe = () => () => {};
const client = () => true;
const server = () => false;

export function useHydrated() {
  return useSyncExternalStore(subscribe, client, server);
}

/** The first hydrated render must match the server. Thereafter a preference
 * seeds an editable draft once per reader, including when the host changes. */
export function useBrowserPreference<T>(read: () => T, fallback: T) {
  const ready = useHydrated();
  const source = ready ? read : undefined;
  const [previous, setPrevious] = useState(() => source);
  const [value, setValue] = useState<T>(() => source ? source() : fallback);
  if (previous !== source) {
    setPrevious(() => source);
    setValue(() => source ? source() : fallback);
  }
  return [value, setValue] as const;
}
