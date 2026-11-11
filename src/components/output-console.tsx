"use client";

import { motion, useReducedMotion } from "motion/react";
import { EASE } from "@/lib/motion";

/**
 * Where the generated prompt appears, in Geist Mono. While forging, a thin
 * streak of light travels around the border. The streak is an SVG stroke, not
 * a gradient, and it stops when forging finishes or with reduced motion.
 */
export function OutputConsole({
  text,
  forging,
}: {
  text: string;
  forging: boolean;
}) {
  const reduced = useReducedMotion() ?? false;

  return (
    <div className="relative rounded-md border border-line-strong bg-raised">
      {forging && !reduced && (
        <svg
          aria-hidden="true"
          data-testid="light-beam"
          className="pointer-events-none absolute -inset-px size-[calc(100%+2px)]"
        >
          <motion.rect
            x="0.75"
            y="0.75"
            width="calc(100% - 1.5px)"
            height="calc(100% - 1.5px)"
            rx="6"
            pathLength={1}
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="0.16 0.84"
            animate={{ strokeDashoffset: [0, -1] }}
            transition={{
              duration: 1.8,
              ease: EASE.linear,
              repeat: Infinity,
            }}
          />
        </svg>
      )}

      <div
        role="region"
        aria-label="Generated prompt"
        aria-live="polite"
        aria-busy={forging}
        className="min-h-32 px-4 py-3.5 font-mono text-[0.9375rem] leading-relaxed break-words whitespace-pre-wrap text-foreground"
      >
        {text}
        {(forging || text.length > 0) && (
          <span
            aria-hidden="true"
            className={
              forging
                ? "cursor-block ml-px inline-block h-[1.1em] w-[0.6ch] translate-y-[0.2em] bg-ink"
                : "hidden"
            }
          />
        )}
      </div>
    </div>
  );
}
