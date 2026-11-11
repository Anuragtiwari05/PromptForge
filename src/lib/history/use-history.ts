"use client";

import { useSyncExternalStore } from "react";
import {
  HISTORY_EVENT,
  HISTORY_KEY,
  parseHistory,
  readRawHistory,
  type HistoryEntry,
} from "@/lib/history/store";

const EMPTY: HistoryEntry[] = [];
let cachedRaw: string | null | undefined;
let cachedEntries: HistoryEntry[] = EMPTY;

function subscribe(notify: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === HISTORY_KEY || event.key === null) notify();
  };
  window.addEventListener(HISTORY_EVENT, notify);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(HISTORY_EVENT, notify);
    window.removeEventListener("storage", onStorage);
  };
}

/** The same array until the stored text changes, as useSyncExternalStore needs. */
function getSnapshot(): HistoryEntry[] {
  const raw = readRawHistory();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedEntries = raw ? parseHistory(raw) : EMPTY;
  }
  return cachedEntries;
}

/** The saved history, newest first. Updates when it changes here or in another tab. */
export function useHistory(): HistoryEntry[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

/** Ask the forge flow to open a saved entry. */
export const OPEN_HISTORY_EVENT = "pf-open-history";

export function openHistoryEntry(entry: HistoryEntry): void {
  window.dispatchEvent(
    new CustomEvent<HistoryEntry>(OPEN_HISTORY_EVENT, { detail: entry }),
  );
}
