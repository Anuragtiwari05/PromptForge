"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  getRecognitionConstructor,
  readResults,
  type RecognitionLike,
} from "@/lib/voice/recognition";
import {
  initialVoiceState,
  reduceVoice,
  secondsLeft,
  showCountdown,
  VOICE_ERROR_MESSAGES,
  type VoiceEffect,
  type VoiceEvent,
  type VoiceState,
  type VoiceStatus,
} from "@/lib/voice/state";

/** How long to wait for the browser to confirm a stop before giving up on it. */
const STOP_GRACE_MS = 2000;

const noopSubscribe = () => () => {};

/**
 * "unknown" on the server and during hydration, so the page never flashes the
 * wrong state, then "yes" or "no" once the browser can be asked.
 */
export function useVoiceSupport(): "unknown" | "yes" | "no" {
  return useSyncExternalStore(
    noopSubscribe,
    () => (getRecognitionConstructor() ? "yes" : "no"),
    () => "unknown",
  );
}

export interface VoiceInput {
  status: VoiceStatus;
  /** Plain-words explanation when status is "error". */
  errorMessage: string | null;
  /** Text the recognizer is still guessing at. */
  interim: string;
  /** Seconds left, only in the last stretch of a recording. */
  countdown: number | null;
  start: () => void;
  stop: () => void;
}

/**
 * Voice input on top of the browser's SpeechRecognition. `onFinal` receives
 * each piece of finished text exactly as the browser wrote it, in the original
 * script. The state machine in state.ts decides when to restart and when to
 * stop; this hook only carries out what it asks for.
 */
export function useVoiceInput({
  lang,
  maxSeconds,
  onFinal,
}: {
  lang: string;
  maxSeconds: number;
  onFinal: (text: string) => void;
}): VoiceInput {
  const [state, setState] = useState<VoiceState>(() =>
    initialVoiceState(maxSeconds),
  );
  const [interim, setInterim] = useState("");

  // The latest state and callbacks, for the browser callbacks that outlive a render.
  const stateRef = useRef(state);
  const langRef = useRef(lang);
  const onFinalRef = useRef(onFinal);
  const recognizer = useRef<RecognitionLike | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dispatchRef = useRef<(event: VoiceEvent) => void>(() => {});

  useEffect(() => {
    langRef.current = lang;
    onFinalRef.current = onFinal;
  });

  const run = useCallback((effect: VoiceEffect) => {
    if (effect === "start") {
      const Recognition = getRecognitionConstructor();
      if (!Recognition) {
        dispatchRef.current({ type: "error", code: "unknown" });
        return;
      }
      const rec = new Recognition();
      rec.lang = langRef.current;
      rec.continuous = true;
      rec.interimResults = true;
      // A recognizer that has been replaced must not report any more.
      const current = () => recognizer.current === rec;
      rec.onstart = () => current() && dispatchRef.current({ type: "started" });
      rec.onresult = (event) => {
        if (!current()) return;
        const { final, interim: guess } = readResults(event);
        setInterim(guess);
        if (final.trim() || guess.trim())
          dispatchRef.current({ type: "heard" });
        if (final.trim()) onFinalRef.current(final);
      };
      rec.onerror = (event) =>
        current() && dispatchRef.current({ type: "error", code: event.error });
      rec.onend = () => {
        if (!current()) return;
        if (stopTimer.current) clearTimeout(stopTimer.current);
        setInterim("");
        dispatchRef.current({ type: "ended" });
      };
      recognizer.current = rec;
      try {
        rec.start();
      } catch {
        dispatchRef.current({ type: "error", code: "unknown" });
      }
    } else if (effect === "stop" || effect === "abort") {
      const rec = recognizer.current;
      if (!rec) return;
      try {
        if (effect === "stop") rec.stop();
        else rec.abort();
      } catch {
        // Already stopped.
      }
      // If the browser never confirms, end the recording anyway.
      if (stopTimer.current) clearTimeout(stopTimer.current);
      stopTimer.current = setTimeout(() => {
        if (recognizer.current === rec) {
          rec.onend?.();
          recognizer.current = null;
        }
      }, STOP_GRACE_MS);
    }
  }, []);

  const dispatch = useCallback(
    (event: VoiceEvent) => {
      const step = reduceVoice(stateRef.current, event);
      stateRef.current = step.state;
      setState(step.state);
      run(step.effect);
    },
    [run],
  );

  useEffect(() => {
    dispatchRef.current = dispatch;
  }, [dispatch]);

  // One tick per second while listening. Automatic restarts keep the status at
  // "listening", so the clock keeps running across them.
  const listening = state.status === "listening";
  useEffect(() => {
    if (!listening) return;
    const id = setInterval(() => dispatch({ type: "tick" }), 1000);
    return () => clearInterval(id);
  }, [listening, dispatch]);

  // Leaving the page ends the recording.
  useEffect(
    () => () => {
      if (stopTimer.current) clearTimeout(stopTimer.current);
      const rec = recognizer.current;
      recognizer.current = null;
      try {
        rec?.abort();
      } catch {
        // Already stopped.
      }
    },
    [],
  );

  const start = useCallback(() => dispatch({ type: "start" }), [dispatch]);
  const stop = useCallback(() => dispatch({ type: "stop" }), [dispatch]);

  return {
    status: state.status,
    errorMessage: state.error ? VOICE_ERROR_MESSAGES[state.error] : null,
    interim,
    countdown: showCountdown(state) ? secondsLeft(state) : null,
    start,
    stop,
  };
}
