import { describe, expect, it } from "vitest";
import {
  countUp,
  createSpring,
  createTransition,
  DURATION,
  EASE,
  INTRO_TIMELINE,
  INTRO_TOTAL,
  meterBarHeights,
  scoreRing,
  SPRING,
  stepSlide,
} from "@/lib/motion";

describe("motion tokens", () => {
  it("keeps every duration between 150 and 400 ms", () => {
    for (const seconds of Object.values(DURATION)) {
      expect(seconds).toBeGreaterThanOrEqual(0.15);
      expect(seconds).toBeLessThanOrEqual(0.4);
    }
  });

  it("uses the named duration and easing", () => {
    expect(createTransition(false, "slow", "inOut")).toEqual({
      duration: DURATION.slow,
      ease: EASE.inOut,
    });
  });

  it("drops every duration to zero with reduced motion", () => {
    for (const name of Object.keys(DURATION) as Array<keyof typeof DURATION>) {
      expect(createTransition(true, name).duration).toBe(0);
    }
  });

  it("returns a spring, or an instant change with reduced motion", () => {
    expect(createSpring(false, "smooth")).toEqual(SPRING.smooth);
    expect(createSpring(true)).toEqual({ duration: 0 });
  });
});

describe("page load timeline", () => {
  it("finishes in under 1.2 seconds", () => {
    expect(INTRO_TOTAL).toBeLessThan(1.2);
  });

  it("starts the wordmark first and cascades the rest", () => {
    const { wordmark, description, panel, track } = INTRO_TIMELINE;
    expect(wordmark.delay).toBe(0);
    expect(description.delay).toBeGreaterThan(wordmark.delay);
    expect(panel.delay).toBeGreaterThan(description.delay);
    expect(track.delay).toBeGreaterThan(panel.delay);
  });
});

describe("presets for later phases", () => {
  it("slides steps horizontally and crossfades, with no travel under reduced motion", () => {
    expect(stepSlide(1, false).initial.x).toBe(32);
    expect(stepSlide(1, false).exit.x).toBe(-32);
    expect(stepSlide(-1, false).initial.x).toBe(-32);
    expect(stepSlide(1, true).initial.x).toBe(0);
    expect(stepSlide(1, true).initial.opacity).toBe(0);
  });

  it("draws the score ring in proportion to the score and clamps it", () => {
    expect(scoreRing(72).animate.pathLength).toBeCloseTo(0.72);
    expect(scoreRing(140).animate.pathLength).toBe(1);
    expect(scoreRing(-5).animate.pathLength).toBe(0);
  });

  it("jumps straight to the final count with reduced motion", () => {
    const seen: number[] = [];
    countUp(0, 84, (value) => seen.push(value), true);
    expect(seen).toEqual([84]);
  });

  it("makes meter bars that follow the level and never vanish", () => {
    const quiet = meterBarHeights(0);
    const loud = meterBarHeights(1);
    expect(quiet).toHaveLength(5);
    expect(Math.min(...quiet)).toBeGreaterThan(0);
    expect(Math.max(...loud)).toBeLessThanOrEqual(1);
    expect(Math.max(...loud)).toBeGreaterThan(Math.max(...quiet));
  });
});
