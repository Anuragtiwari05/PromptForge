"use client";

import { animate } from "motion";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import {
  createSpring,
  createTransition,
  EASE,
  INTRO_KEYFRAMES,
  type DurationName,
  type EaseName,
  type IntroKind,
  type MotionTransition,
} from "@/lib/motion";

/** A tween that respects the visitor's reduced-motion setting. */
export function useTransition(
  duration: DurationName = "base",
  ease: EaseName = "out",
): MotionTransition {
  const reduced = useReducedMotion() ?? false;
  return createTransition(reduced, duration, ease);
}

/** A spring that respects the visitor's reduced-motion setting. */
export function useSpring(kind: "snappy" | "smooth" = "snappy") {
  const reduced = useReducedMotion() ?? false;
  return createSpring(reduced, kind);
}

// ---------------------------------------------------------------------------
// Page load sequence
// ---------------------------------------------------------------------------

let introState: "unknown" | "playing" | "off" = "unknown";

/**
 * Whether the page load sequence is playing. Decided once from the attribute
 * the inline script set, so a development remount cannot change the answer.
 */
export function isIntroPlaying(): boolean {
  if (typeof document === "undefined") return false;
  if (introState === "unknown") {
    introState =
      document.documentElement.getAttribute("data-intro") === "play"
        ? "playing"
        : "off";
  }
  return introState === "playing";
}

export function finishIntro(): void {
  introState = "off";
  document.documentElement.setAttribute("data-intro", "done");
}

/**
 * Animate an element in as part of the page load sequence. Returns a ref for
 * the element. Does nothing when the sequence is not playing.
 */
export function useIntroAnimation<T extends HTMLElement>(
  kind: IntroKind,
  timing: { delay: number; duration: number },
) {
  const ref = useRef<T>(null);
  const { delay, duration } = timing;

  useEffect(() => {
    const element = ref.current;
    if (!element || !isIntroPlaying()) return;
    const controls = animate(element, INTRO_KEYFRAMES[kind], {
      delay,
      duration,
      ease: EASE.out,
    });
    return () => controls.stop();
  }, [kind, delay, duration]);

  return ref;
}
