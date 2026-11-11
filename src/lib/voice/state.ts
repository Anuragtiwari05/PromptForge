/**
 * The voice input state machine. It is a pure function: it takes the current
 * state and an event and returns the next state plus one thing the hook should
 * do with the browser's recognizer. Keeping it free of timers and the browser
 * makes the time limit and the automatic restart easy to test.
 */

export type VoiceStatus =
  "idle" | "starting" | "listening" | "stopping" | "error";

/** Fatal problems the visitor is told about in plain words. */
export type VoiceErrorCode =
  "not-allowed" | "no-speech" | "network" | "audio-capture" | "unknown";

export interface VoiceState {
  status: VoiceStatus;
  /** Seconds spent listening in this recording. */
  elapsed: number;
  maxSeconds: number;
  error: VoiceErrorCode | null;
  /** True once any speech was heard in this recording. */
  heard: boolean;
  /** Automatic restarts since the last second ticked. Guards against a restart loop. */
  quickRestarts: number;
}

export type VoiceEvent =
  | { type: "start" }
  /** The recognizer reports it is listening. */
  | { type: "started" }
  /** One second passed. */
  | { type: "tick" }
  /** Speech was recognized. */
  | { type: "heard" }
  /** The visitor pressed stop. */
  | { type: "stop" }
  /** The recognizer ended, for any reason. */
  | { type: "ended" }
  /** The recognizer reported an error, using the Web Speech error name. */
  | { type: "error"; code: string };

/** What the hook should do with the recognizer after a transition. */
export type VoiceEffect = "start" | "stop" | "abort" | null;

export interface VoiceStep {
  state: VoiceState;
  effect: VoiceEffect;
}

/** The countdown is shown for this many seconds before the limit. */
export const COUNTDOWN_SECONDS = 30;
/** More automatic restarts than this within one second means something is wrong. */
const MAX_QUICK_RESTARTS = 3;

export function initialVoiceState(maxSeconds: number): VoiceState {
  return {
    status: "idle",
    elapsed: 0,
    maxSeconds,
    error: null,
    heard: false,
    quickRestarts: 0,
  };
}

export function secondsLeft(state: VoiceState): number {
  return Math.max(0, state.maxSeconds - state.elapsed);
}

/** True in the last COUNTDOWN_SECONDS of a recording. */
export function showCountdown(state: VoiceState): boolean {
  return (
    state.status === "listening" && secondsLeft(state) <= COUNTDOWN_SECONDS
  );
}

/** Map a Web Speech error name to a code the interface has words for. */
export function toErrorCode(name: string): VoiceErrorCode | "ignore" {
  switch (name) {
    case "not-allowed":
    case "service-not-allowed":
      return "not-allowed";
    case "no-speech":
      return "no-speech";
    case "network":
      return "network";
    case "audio-capture":
      return "audio-capture";
    case "aborted":
      return "ignore";
    default:
      return "unknown";
  }
}

export const VOICE_ERROR_MESSAGES: Record<VoiceErrorCode, string> = {
  "not-allowed":
    "Microphone access is blocked. Click the lock icon next to the address, allow the microphone for this site, then try again.",
  "no-speech":
    "We didn't hear anything. Check that your microphone is on, then try again.",
  network:
    "Voice input needs an internet connection, because your browser's speech service runs online. Check your connection and try again.",
  "audio-capture":
    "No microphone was found. Plug one in or check your sound settings, then try again.",
  unknown: "Voice input stopped unexpectedly. Try again.",
};

const fail = (state: VoiceState, code: VoiceErrorCode): VoiceStep => ({
  state: { ...state, status: "error", error: code },
  effect: "abort",
});

export function reduceVoice(state: VoiceState, event: VoiceEvent): VoiceStep {
  const none = (next: VoiceState = state): VoiceStep => ({
    state: next,
    effect: null,
  });

  switch (event.type) {
    case "start": {
      if (state.status !== "idle" && state.status !== "error") return none();
      return {
        state: {
          ...initialVoiceState(state.maxSeconds),
          status: "starting",
        },
        effect: "start",
      };
    }

    case "started":
      // After an automatic restart the status is already "listening".
      return state.status === "starting"
        ? none({ ...state, status: "listening" })
        : none();

    case "heard":
      return state.status === "listening" || state.status === "starting"
        ? none({ ...state, heard: true })
        : none();

    case "tick": {
      if (state.status !== "listening") return none();
      const elapsed = state.elapsed + 1;
      const next = { ...state, elapsed, quickRestarts: 0 };
      if (elapsed >= state.maxSeconds) {
        return { state: { ...next, status: "stopping" }, effect: "stop" };
      }
      return none(next);
    }

    case "stop":
      if (state.status === "starting" || state.status === "listening") {
        return { state: { ...state, status: "stopping" }, effect: "stop" };
      }
      return none();

    case "ended": {
      switch (state.status) {
        case "stopping":
        case "starting":
          return none({ ...state, status: "idle" });
        case "listening": {
          // The browser ends recognition after a pause. Carry on while time remains.
          if (secondsLeft(state) <= 0)
            return none({ ...state, status: "idle" });
          if (state.quickRestarts >= MAX_QUICK_RESTARTS) {
            return fail(state, "unknown");
          }
          return {
            state: { ...state, quickRestarts: state.quickRestarts + 1 },
            effect: "start",
          };
        }
        default:
          // idle, or an error that is already showing
          return none();
      }
    }

    case "error": {
      if (state.status === "idle" || state.status === "error") return none();
      const code = toErrorCode(event.code);
      if (code === "ignore") return none();
      // Browsers report silence as an error. If the visitor already spoke, it is
      // only a pause and the recognizer restarts when it ends.
      if (code === "no-speech" && state.heard) return none();
      // While stopping, the recording is over; keep what was heard.
      if (state.status === "stopping") return none();
      return fail(state, code);
    }
  }
}
