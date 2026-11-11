import { describe, expect, it } from "vitest";
import {
  burstMessage,
  dailyMessage,
  DAY_MS,
  formatWait,
  MINUTE_MS,
  secondsUntilAllowed,
} from "@/lib/limits/limits";

const now = new Date("2026-11-11T12:00:00.000Z");
const ago = (ms: number) => new Date(now.getTime() - ms);

describe("secondsUntilAllowed", () => {
  it("is 0 while under the limit", () => {
    expect(secondsUntilAllowed([], 5, DAY_MS, now)).toBe(0);
    expect(secondsUntilAllowed([ago(1000), ago(500)], 3, DAY_MS, now)).toBe(0);
  });

  it("waits until the oldest call leaves the window when exactly at the limit", () => {
    const calls = [ago(DAY_MS - 90_000), ago(1000), ago(500)];
    // At the limit of 3: the oldest call leaves in 90 seconds.
    expect(secondsUntilAllowed(calls, 3, DAY_MS, now)).toBe(90);
  });

  it("waits for enough calls to leave when over the limit", () => {
    // 4 calls, limit 3: two must leave, so wait for the second oldest.
    const calls = [
      ago(DAY_MS - 30_000),
      ago(DAY_MS - 120_000 + 60_000), // second oldest leaves in 60 seconds
      ago(1000),
      ago(500),
    ];
    expect(secondsUntilAllowed(calls, 3, DAY_MS, now)).toBe(60);
  });

  it("rounds up to whole seconds and never returns less than 1", () => {
    expect(secondsUntilAllowed([ago(MINUTE_MS - 1)], 1, MINUTE_MS, now)).toBe(
      1,
    );
    expect(
      secondsUntilAllowed([ago(MINUTE_MS - 1500)], 1, MINUTE_MS, now),
    ).toBe(2);
  });
});

describe("messages", () => {
  it("formats waits in plain words", () => {
    expect(formatWait(1)).toBe("1 second");
    expect(formatWait(20)).toBe("20 seconds");
    expect(formatWait(61)).toBe("2 minutes");
    expect(formatWait(3600)).toBe("60 minutes");
    expect(formatWait(3 * 3600)).toBe("about 3 hours");
    expect(formatWait(23.6 * 3600)).toBe("about 24 hours");
  });

  it("says what happened and when to come back", () => {
    expect(dailyMessage(5, 23 * 3600)).toBe(
      "You've used today's 5 prompts. Come back in about 23 hours.",
    );
    expect(dailyMessage(1, 3600)).toBe(
      "You've used today's 1 prompt. Come back in 60 minutes.",
    );
    expect(burstMessage(20)).toBe(
      "You're going a little fast. Try again in 20 seconds.",
    );
  });
});
