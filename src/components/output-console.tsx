"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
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
  const regionRef = useRef<HTMLDivElement>(null);

  // Follow the newest text while the prompt streams in. When it is finished, or
  // a different version is shown, start at the top so it reads from the start.
  useEffect(() => {
    const region = regionRef.current;
    if (!region) return;
    region.scrollTop = forging ? region.scrollHeight : 0;
  }, [text, forging]);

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
        ref={regionRef}
        role="region"
        aria-label="Generated prompt"
        aria-busy={forging}
        // Scrollable, so it must be reachable with the keyboard.
        tabIndex={0}
        className="max-h-[32rem] min-h-32 overflow-y-auto px-4 py-3.5 font-mono text-[0.9375rem] leading-relaxed break-words whitespace-pre-wrap text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink"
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
