"use client";

import { useReducedMotion } from "motion/react";
import {
  createTransition,
  type DurationName,
  type EaseName,
  type MotionTransition,
} from "@/lib/motion";

/** A transition that respects the visitor's reduced-motion setting. */
export function useTransition(
  duration: DurationName = "base",
  ease: EaseName = "mechanical",
): MotionTransition {
  const reduced = useReducedMotion() ?? false;
  return createTransition(reduced, duration, ease);
}
