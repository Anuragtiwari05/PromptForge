/**
 * Shared motion tokens. Every animation in PromptForge takes its timing from
 * here so the whole app moves with one feel: short, smooth, slightly
 * mechanical.
 *
 * Durations are in seconds (the unit the `motion` package uses) and stay
 * between 150 ms and 300 ms. The same values exist as CSS variables in
 * globals.css (--motion-fast, --motion-base, --motion-slow) for plain CSS
 * transitions.
 */

export const DURATION = {
  fast: 0.15,
  base: 0.2,
  slow: 0.3,
} as const;

export type DurationName = keyof typeof DURATION;

/** Cubic béziers as [x1, y1, x2, y2], accepted by `motion` directly. */
export const EASE = {
  /** Quick start, firm stop. The default for anything that moves. */
  mechanical: [0.3, 0, 0.1, 1],
  /** Buttons pressing down and releasing. */
  press: [0.4, 0, 0.2, 1],
} as const;

export type EaseName = keyof typeof EASE;

export interface MotionTransition {
  duration: number;
  ease: readonly [number, number, number, number];
}

/**
 * Build a transition. With reduced motion the duration is zero, so every
 * movement becomes an instant state change.
 */
export function createTransition(
  reducedMotion: boolean,
  duration: DurationName = "base",
  ease: EaseName = "mechanical",
): MotionTransition {
  return {
    duration: reducedMotion ? 0 : DURATION[duration],
    ease: EASE[ease],
  };
}
