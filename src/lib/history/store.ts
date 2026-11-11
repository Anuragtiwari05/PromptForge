import { z } from "zod";
import { petSchema, TARGETS } from "@/lib/forge/schemas";

/**
 * Browser history of forged prompts, kept in localStorage. Nothing here talks
 * to the server. The pure functions work on arrays so they are easy to test;
 * the storage wrappers below them read and write the array and tell the page.
 */

export const HISTORY_KEY = "pf-history";
export const HISTORY_EVENT = "pf-history-changed";
export const MAX_HISTORY = 50;

const shareSchema = z.object({
  slug: z.string(),
  /** Shown once when the link was made. Needed to stop sharing. */
  deleteToken: z.string(),
});
export type SavedShare = z.infer<typeof shareSchema>;

export const historyEntrySchema = z.object({
  sessionId: z.string().uuid(),
  /** The session token, so the full session can be reopened from the server. */
  token: z.string(),
  title: z.string(),
  target: z.enum(TARGETS),
  score: z.number().nullable(),
  content: z.string(),
  pet: petSchema,
  updatedAt: z.string(),
  /** Share links by version number. */
  shares: z.record(z.string(), shareSchema).default({}),
});
export type HistoryEntry = z.infer<typeof historyEntrySchema>;

/** What is saved after each version. Shares are kept from the existing entry. */
export type HistoryUpdate = Omit<HistoryEntry, "shares">;

/**
 * Add or update an entry. An existing entry for the same session is replaced
 * (keeping its share links) and moves to the front; the list stays newest
 * first and never exceeds `max`.
 */
export function upsertEntry(
  entries: HistoryEntry[],
  update: HistoryUpdate,
  max = MAX_HISTORY,
): HistoryEntry[] {
  const existing = entries.find((e) => e.sessionId === update.sessionId);
  const merged: HistoryEntry = { ...update, shares: existing?.shares ?? {} };
  return [
    merged,
    ...entries.filter((e) => e.sessionId !== update.sessionId),
  ].slice(0, max);
}

export function removeEntry(
  entries: HistoryEntry[],
  sessionId: string,
): HistoryEntry[] {
  return entries.filter((e) => e.sessionId !== sessionId);
}

/** Set or clear the share link for one version of one entry. */
export function withShare(
  entries: HistoryEntry[],
  sessionId: string,
  version: number,
  share: SavedShare | null,
): HistoryEntry[] {
  return entries.map((entry) => {
    if (entry.sessionId !== sessionId) return entry;
    const shares = { ...entry.shares };
    if (share) shares[String(version)] = share;
    else delete shares[String(version)];
    return { ...entry, shares };
  });
}

/** Parse what was stored. Entries that no longer fit the shape are dropped. */
export function parseHistory(raw: string | null): HistoryEntry[] {
  if (!raw) return [];
  try {
    const json: unknown = JSON.parse(raw);
    if (!Array.isArray(json)) return [];
    return json
      .map((item) => historyEntrySchema.safeParse(item))
      .flatMap((result) => (result.success ? [result.data] : []))
      .slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Storage. Blocked storage means history simply does not persist.
// ---------------------------------------------------------------------------

export function readRawHistory(): string | null {
  try {
    return localStorage.getItem(HISTORY_KEY);
  } catch {
    return null;
  }
}

export function loadHistory(): HistoryEntry[] {
  return parseHistory(readRawHistory());
}

function write(entries: HistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
  } catch {
    // Storage is full or blocked. The prompt is still on screen.
  }
  window.dispatchEvent(new Event(HISTORY_EVENT));
}

export function recordHistory(update: HistoryUpdate): void {
  write(upsertEntry(loadHistory(), update));
}

export function deleteHistoryEntry(sessionId: string): void {
  write(removeEntry(loadHistory(), sessionId));
}

export function clearHistory(): void {
  write([]);
}

export function saveShare(
  sessionId: string,
  version: number,
  share: SavedShare | null,
): void {
  write(withShare(loadHistory(), sessionId, version, share));
}
