import { describe, expect, it } from "vitest";
import { createTransition, DURATION, EASE } from "@/lib/motion";

describe("motion tokens", () => {
  it("keeps every duration between 150 and 300 ms", () => {
    for (const seconds of Object.values(DURATION)) {
      expect(seconds).toBeGreaterThanOrEqual(0.15);
      expect(seconds).toBeLessThanOrEqual(0.3);
    }
  });

  it("uses the named duration and easing", () => {
    expect(createTransition(false, "slow", "press")).toEqual({
      duration: DURATION.slow,
      ease: EASE.press,
    });
  });

  it("drops every duration to zero with reduced motion", () => {
    for (const name of Object.keys(DURATION) as Array<keyof typeof DURATION>) {
      expect(createTransition(true, name).duration).toBe(0);
    }
  });
});
