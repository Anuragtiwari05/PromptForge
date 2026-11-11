"use client";

import { motion, useReducedMotion } from "motion/react";
import { DURATION, EASE } from "@/lib/motion";

/**
 * The "thinking" line: a thin line that sweeps across the top of the console
 * while PromptForge reads. No spinner. With reduced motion it is a still line.
 */
export function ConsoleSweep() {
  const reduced = useReducedMotion() ?? false;

  return (
    <div
      aria-hidden="true"
      data-testid="console-sweep"
      className="pointer-events-none absolute inset-x-0 top-0 h-px overflow-hidden rounded-t-md"
    >
      {reduced ? (
        <div className="h-px w-full bg-ink" />
      ) : (
        <motion.div
          className="h-px w-1/3 bg-ink"
          initial={{ x: "-100%" }}
          animate={{ x: "300%" }}
          transition={{
            duration: DURATION.slow * 4,
            ease: EASE.inOut,
            repeat: Infinity,
          }}
        />
      )}
    </div>
  );
}
