import { describe, expect, it } from "vitest";
import { pickVoiceLanguage } from "@/lib/voice/languages";
import {
  initialVoiceState,
  reduceVoice,
  showCountdown,
  type VoiceEffect,
  type VoiceEvent,
  type VoiceState,
} from "@/lib/voice/state";

/** Feed events in order and collect the effects the hook would carry out. */
function play(events: VoiceEvent[], maxSeconds = 300, from?: VoiceState) {
  let state = from ?? initialVoiceState(maxSeconds);
  const effects: VoiceEffect[] = [];
  for (const event of events) {
    const step = reduceVoice(state, event);
    state = step.state;
    effects.push(step.effect);
  }
  return { state, effects };
}

const ticks = (n: number): VoiceEvent[] =>
  Array.from({ length: n }, () => ({ type: "tick" }));

const listening = (maxSeconds = 300) =>
  play([{ type: "start" }, { type: "started" }], maxSeconds).state;

describe("voice state machine", () => {
  it("goes idle, starting, listening, stopping, idle", () => {
    const { state, effects } = play([
      { type: "start" },
      { type: "started" },
      { type: "stop" },
      { type: "ended" },
    ]);
    expect(state.status).toBe("idle");
    expect(effects).toEqual(["start", null, "stop", null]);
  });

  it("stops by itself when the time limit is reached", () => {
    const { state, effects } = play([...ticks(300)], 300, listening(300));
    expect(state.status).toBe("stopping");
    expect(effects.at(-1)).toBe("stop");
    expect(effects.slice(0, -1).every((e) => e === null)).toBe(true);

    // The recognizer then ends, and a late end does not restart it.
    expect(reduceVoice(state, { type: "ended" }).state.status).toBe("idle");
  });

  it("shows the countdown only in the last 30 seconds", () => {
    const before = play(ticks(269), 300, listening(300)).state;
    const after = play(ticks(270), 300, listening(300)).state;
    expect(showCountdown(before)).toBe(false);
    expect(showCountdown(after)).toBe(true);
  });

  it("restarts when the browser ends recognition after a pause", () => {
    const { state, effects } = play(
      [...ticks(10), { type: "ended" }],
      300,
      listening(),
    );
    expect(state.status).toBe("listening");
    expect(effects.at(-1)).toBe("start");
    // The clock keeps its place across the restart.
    expect(state.elapsed).toBe(10);
  });

  it("does not restart after the visitor pressed stop", () => {
    const { state, effects } = play(
      [{ type: "stop" }, { type: "ended" }],
      300,
      listening(),
    );
    expect(state.status).toBe("idle");
    expect(effects).toEqual(["stop", null]);
  });

  it("does not restart when no time is left", () => {
    const nearEnd = { ...listening(5), elapsed: 5 };
    const { state, effects } = play([{ type: "ended" }], 5, nearEnd);
    expect(state.status).toBe("idle");
    expect(effects).toEqual([null]);
  });

  it("gives up on a restart loop", () => {
    const { state } = play(
      Array.from({ length: 5 }, () => ({ type: "ended" }) as const),
      300,
      listening(),
    );
    expect(state).toMatchObject({ status: "error", error: "unknown" });
  });

  it("turns browser errors into plain error states", () => {
    for (const [name, code] of [
      ["not-allowed", "not-allowed"],
      ["service-not-allowed", "not-allowed"],
      ["network", "network"],
      ["audio-capture", "audio-capture"],
      ["no-speech", "no-speech"],
    ] as const) {
      const { state, effects } = play(
        [{ type: "error", code: name }],
        300,
        listening(),
      );
      expect(state).toMatchObject({ status: "error", error: code });
      expect(effects[0]).toBe("abort");
    }
  });

  it("treats silence after speech as a pause, not an error", () => {
    const { state } = play(
      [
        { type: "heard" },
        { type: "error", code: "no-speech" },
        { type: "ended" },
      ],
      300,
      listening(),
    );
    expect(state.status).toBe("listening");
  });

  it("ignores an abort the app asked for, and can start again after an error", () => {
    expect(
      play([{ type: "error", code: "aborted" }], 300, listening()).state.status,
    ).toBe("listening");

    const failed = play(
      [{ type: "error", code: "network" }],
      300,
      listening(),
    ).state;
    const again = reduceVoice(failed, { type: "start" });
    expect(again.state).toMatchObject({
      status: "starting",
      error: null,
      elapsed: 0,
    });
    expect(again.effect).toBe("start");
  });
});

describe("voice language", () => {
  it("prefers the last pick, then the browser language, then English", () => {
    expect(pickVoiceLanguage("ta-IN", ["hi-IN"])).toBe("ta-IN");
    expect(pickVoiceLanguage(null, ["hi"])).toBe("hi-IN");
    expect(pickVoiceLanguage(null, ["fr-FR", "te-IN"])).toBe("te-IN");
    expect(pickVoiceLanguage(null, ["en-US"])).toBe("en-IN");
    expect(pickVoiceLanguage("xx-XX", ["fr-FR"])).toBe("en-IN");
  });
});
