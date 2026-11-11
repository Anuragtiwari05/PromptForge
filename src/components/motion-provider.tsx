"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/**
 * Wraps the app so every `motion` component follows the visitor's
 * reduced-motion setting. Components should still take timings from
 * `useTransition`, which drops durations to zero in that case.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
