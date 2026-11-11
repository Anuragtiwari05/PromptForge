import { animate } from "motion";

/**
 * Shared motion tokens and presets. Every animation in PromptForge takes its
 * timing from here so the whole app moves with one feel: smooth, springy and
 * quick. Every animation needs a purpose.
 *
 * Durations are in seconds (the unit `motion` uses). Most animations sit
 * between 150 and 400 ms. The same values exist as CSS variables in
 * globals.css (--motion-fast, --motion-base, --motion-slow).
 *
 * With reduced motion every helper here collapses to an instant state change.
 */

export const DURATION = {
  fast: 0.15,
  base: 0.25,
  slow: 0.4,
} as const;

export type DurationName = keyof typeof DURATION;

/** Cubic béziers as [x1, y1, x2, y2], accepted by `motion` directly. */
export const EASE = {
  /** Fast start, long smooth settle. The default for anything that moves. */
  out: [0.22, 1, 0.36, 1],
  /** Symmetric, for loops and fills. */
  inOut: [0.65, 0, 0.35, 1],
  linear: [0, 0, 1, 1],
} as const;

export type EaseName = keyof typeof EASE;

/** Spring settings for presses, slides and anything that should feel physical. */
export const SPRING = {
  snappy: { type: "spring", stiffness: 520, damping: 36, mass: 0.9 },
  smooth: { type: "spring", stiffness: 260, damping: 30, mass: 1 },
} as const;

export interface MotionTransition {
  duration: number;
  ease: readonly [number, number, number, number];
}

/**
 * Build a tween. With reduced motion the duration is zero, so every movement
 * becomes an instant state change.
 */
export function createTransition(
  reducedMotion: boolean,
  duration: DurationName = "base",
  ease: EaseName = "out",
): MotionTransition {
  return {
    duration: reducedMotion ? 0 : DURATION[duration],
    ease: EASE[ease],
  };
}

/** Same as createTransition but returns a spring (or an instant change). */
export function createSpring(
  reducedMotion: boolean,
  kind: keyof typeof SPRING = "snappy",
) {
  return reducedMotion ? { duration: 0 } : SPRING[kind];
}

// ---------------------------------------------------------------------------
// Presets. Plain data that works with `motion` components or `animate()`.
// ---------------------------------------------------------------------------

/** Page load: items start hidden and animate to rest. */
export type IntroKind = "mask" | "rise" | "draw" | "fade";

export const INTRO_KEYFRAMES: Record<
  IntroKind,
  Record<string, Array<string | number>>
> = {
  /** Text rises into view from behind a mask (parent clips overflow). */
  mask: { transform: ["translateY(105%)", "translateY(0%)"] },
  /** A panel rises slightly while fading in. */
  rise: {
    opacity: [0, 1],
    transform: ["translateY(16px)", "translateY(0px)"],
  },
  /** A line draws from left to right. */
  draw: { transform: ["scaleX(0)", "scaleX(1)"] },
  /** Plain fade. */
  fade: { opacity: [0, 1] },
};

/**
 * The page load sequence, under 1.2 s in total. Delays and durations in
 * seconds. The wordmark decodes first, the rest follow in a cascade.
 */
export const INTRO_TIMELINE = {
  wordmark: { delay: 0, duration: 0.8 },
  description: { delay: 0.3, duration: 0.45 },
  panel: { delay: 0.55, duration: 0.4 },
  track: { delay: 0.8, duration: 0.35 },
} as const;

/** Total length of the page load sequence in seconds. */
export const INTRO_TOTAL = Math.max(
  ...Object.values(INTRO_TIMELINE).map((t) => t.delay + t.duration),
);

/** Buttons and chips press down like physical keys. */
export const PRESS = {
  button: { scale: 0.97 },
  chip: { scale: 0.94 },
} as const;

/** Step changes: content slides horizontally with a short crossfade. */
export function stepSlide(direction: 1 | -1, reducedMotion: boolean) {
  const distance = reducedMotion ? 0 : 32;
  return {
    initial: { opacity: 0, x: direction * distance },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: direction * -distance },
  };
}

/** Score ring: the stroke draws to the score (0 to 100) around the ring. */
export function scoreRing(score: number) {
  const clamped = Math.min(100, Math.max(0, score));
  return {
    initial: { pathLength: 0 },
    animate: { pathLength: clamped / 100 },
  };
}

/** Count a number up from `from` to `to`, calling `onUpdate` each frame. */
export function countUp(
  from: number,
  to: number,
  onUpdate: (value: number) => void,
  reducedMotion: boolean,
): { stop: () => void } {
  if (reducedMotion) {
    onUpdate(to);
    return { stop: () => undefined };
  }
  const controls = animate(from, to, {
    duration: DURATION.slow * 2,
    ease: EASE.out,
    onUpdate: (value) => onUpdate(Math.round(value)),
  });
  return { stop: () => controls.stop() };
}

/**
 * Mic level meter: each thin bar's height (0 to 1) from a level (0 to 1) and
 * its index, so neighbouring bars peak at different heights.
 */
export function meterBarHeights(level: number, bars = 5): number[] {
  const clamped = Math.min(1, Math.max(0, level));
  return Array.from({ length: bars }, (_, index) => {
    const shape = 0.45 + 0.55 * Math.abs(Math.sin((index + 1) * 1.7));
    return Math.max(0.12, Math.min(1, clamped * shape * 1.2));
  });
}
