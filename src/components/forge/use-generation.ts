"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { UiError } from "@/components/flow/error-notice";
import { ApiError, fetchSession, sendScore } from "@/lib/client/api";
import { streamRequest } from "@/lib/client/stream";
import type { Pet, StreamEvent, Version } from "@/lib/forge/schemas";
import type { SessionView } from "@/lib/session/schemas";

/**
 * One streaming request at a time: generate, refine, rebuild or re-forge.
 * While it runs, the live PET, the streamed text and the new versions are held
 * here. When it ends the session is fetched again, so the saved state is the
 * single source of truth and the live overlay is dropped.
 */

export interface Generation {
  running: boolean;
  stage: "pet" | "prompt" | "score" | null;
  /** The prompt text as it streams in. */
  text: string;
  /** True while prompt text is arriving. */
  streaming: boolean;
  /** The text on screen is incomplete (the stream failed or was stopped). */
  partial: boolean;
  error: UiError | null;
  /** The live PET, until the saved session catches up. */
  livePet: Pet | null;
  /** Counts PET events in this run, so the track can step through its nodes. */
  petEvents: number;
  /** Live versions (with scores as they arrive), until the saved session catches up. */
  liveVersions: Version[] | null;
  /** The version whose scoring failed, if any. */
  scoreFailed: number | null;
}

const IDLE: Generation = {
  running: false,
  stage: null,
  text: "",
  streaming: false,
  partial: false,
  error: null,
  livePet: null,
  petEvents: 0,
  liveVersions: null,
  scoreFailed: null,
};

const RETRY_AFTER_STOP_MS = 700;

export function useGeneration(args: {
  session: SessionView;
  token: string;
  onSession: (session: SessionView) => void;
}) {
  const { session, token, onSession } = args;
  const [state, setState] = useState<Generation>(IDLE);
  const controller = useRef<AbortController | null>(null);
  const last = useRef<{ path: string; body: unknown } | null>(null);
  // The saved versions, readable inside stream callbacks without stale closures.
  const saved = useRef<Version[]>(session.versions);
  useEffect(() => {
    saved.current = session.versions;
  }, [session.versions]);

  const sync = useCallback(async () => {
    try {
      const fresh = await fetchSession(session.id, token);
      onSession(fresh.session);
      setState((s) => ({ ...s, liveVersions: null, livePet: null }));
    } catch {
      // Keep the live overlay. The next action will sync again.
    }
  }, [session.id, token, onSession]);

  const handle = useCallback((event: StreamEvent) => {
    setState((s) => {
      switch (event.type) {
        case "stage":
          return {
            ...s,
            stage: event.stage,
            streaming: event.stage === "prompt",
            ...(event.stage === "prompt" ? { text: "", partial: false } : {}),
          };
        case "pet":
          return { ...s, livePet: event.pet, petEvents: s.petEvents + 1 };
        case "text":
          return { ...s, text: s.text + event.delta };
        case "version": {
          const base = s.liveVersions ?? saved.current;
          const next = [
            ...base.filter((v) => v.number !== event.version.number),
            event.version,
          ];
          return {
            ...s,
            liveVersions: next,
            text: "",
            streaming: false,
            partial: false,
            scoreFailed: null,
          };
        }
        case "score": {
          const next = (s.liveVersions ?? saved.current).map((v) =>
            v.number === event.version ? { ...v, score: event.score } : v,
          );
          return { ...s, liveVersions: next };
        }
        case "score_error":
          return { ...s, scoreFailed: event.version };
        case "error":
          return {
            ...s,
            streaming: false,
            partial: s.text.length > 0,
            error: { message: event.message, retryable: event.retryable },
          };
        case "done":
          return s;
      }
    });
  }, []);

  const start = useCallback(
    async (path: string, body?: unknown) => {
      last.current = { path, body };
      const run = new AbortController();
      controller.current = run;
      setState((s) => ({
        ...s,
        running: true,
        stage: null,
        streaming: false,
        text: "",
        partial: false,
        error: null,
        scoreFailed: null,
      }));

      for (let attempt = 0; ; attempt += 1) {
        try {
          await streamRequest(path, {
            token,
            body,
            signal: run.signal,
            onEvent: handle,
          });
          break;
        } catch (caught) {
          if (caught instanceof DOMException && caught.name === "AbortError") {
            setState((s) => ({
              ...s,
              streaming: false,
              partial: s.text.length > 0,
              error: {
                message: "Stopped. The text above was not saved.",
                retryable: true,
              },
            }));
            break;
          }
          // Right after a Stop the server may still be closing the old run.
          if (
            caught instanceof ApiError &&
            caught.status === 409 &&
            /already being written/i.test(caught.message) &&
            attempt < 3
          ) {
            await new Promise((resolve) =>
              setTimeout(resolve, RETRY_AFTER_STOP_MS),
            );
            continue;
          }
          setState((s) => ({
            ...s,
            streaming: false,
            error: {
              message:
                caught instanceof ApiError
                  ? caught.message
                  : "Something went wrong. Try again in a moment.",
              retryable: caught instanceof ApiError ? caught.retryable : true,
            },
          }));
          break;
        }
      }

      controller.current = null;
      setState((s) => ({
        ...s,
        running: false,
        streaming: false,
        stage: null,
      }));
      await sync();
    },
    [token, handle, sync],
  );

  const stop = useCallback(() => controller.current?.abort(), []);

  const retry = useCallback(() => {
    const request = last.current;
    if (request) void start(request.path, request.body);
  }, [start]);

  /** Score a saved version again, when the first scoring failed. */
  const rescore = useCallback(
    async (version: number) => {
      setState((s) => ({
        ...s,
        running: true,
        stage: "score",
        error: null,
        scoreFailed: null,
      }));
      try {
        const response = await sendScore(session.id, token, version);
        onSession(response.session);
      } catch (caught) {
        setState((s) => ({
          ...s,
          scoreFailed: version,
          error: {
            message:
              caught instanceof ApiError
                ? caught.message
                : "The score isn't available right now.",
            retryable: false,
          },
        }));
      } finally {
        setState((s) => ({ ...s, running: false, stage: null }));
      }
    },
    [session.id, token, onSession],
  );

  const dismissError = useCallback(
    () => setState((s) => ({ ...s, error: null })),
    [],
  );

  return { state, start, stop, retry, rescore, dismissError };
}
