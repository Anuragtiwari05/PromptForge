import { z } from "zod";

/**
 * The browser keeps the current session's id and secret token so a refresh
 * resumes where the visitor was. Storage can be blocked, so every access is
 * wrapped and the app works without it (a refresh then starts over).
 */

export const SESSION_STORAGE_KEY = "pf-session";

const storedSchema = z.object({
  id: z.string().uuid(),
  token: z.string().min(10).max(200),
});
export type StoredSession = z.infer<typeof storedSchema>;

export function loadStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = storedSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage is blocked. The session still works until the page is refreshed.
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}
