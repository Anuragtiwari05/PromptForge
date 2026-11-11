"use client";

import { motion, useReducedMotion } from "motion/react";
import { createTransition, INTRO_TIMELINE } from "@/lib/motion";
import { useIntroAnimation } from "@/lib/use-motion";
import { cn } from "@/lib/utils";

export const STATIONS = ["Persona", "Environment", "Task"] as const;

export type StationState = "idle" | "working" | "done";
export type StationStates = readonly [StationState, StationState, StationState];

export const IDLE_STATIONS: StationStates = ["idle", "idle", "idle"];

const STATE_TEXT: Record<StationState, string> = {
  idle: "waiting",
  working: "working",
  done: "done",
};

const NODE = 20; // px

/**
 * The PET track: Persona, Environment, Task, joined by a thin line. Idle
 * nodes are outlined circles. While forging, a white fill travels along the
 * line and each node fills solid with a check mark as it completes.
 */
export function PetTrack({ stations }: { stations: StationStates }) {
  const reduced = useReducedMotion() ?? false;
  const lineRef = useIntroAnimation<HTMLDivElement>(
    "draw",
    INTRO_TIMELINE.track,
  );

  // The fill reaches the furthest node that is working or done.
  const reached = stations.reduce(
    (max, state, index) => (state === "idle" ? max : index),
    -1,
  );
  const fill = reached < 0 ? 0 : reached / (STATIONS.length - 1);
  const travel = createTransition(reduced, "slow", "inOut");

  return (
    <div className="relative">
      {/* The line sits behind the nodes, centred on them. */}
      <div
        ref={lineRef}
        data-intro-item="draw"
        aria-hidden="true"
        className="absolute right-[10px] left-[10px] h-px bg-line-strong"
        style={{ top: NODE / 2 }}
      >
        <motion.div
          className="h-full origin-left bg-ink"
          initial={false}
          animate={{ scaleX: fill }}
          transition={travel}
        />
      </div>

      <ol aria-label="Forge progress" className="relative flex justify-between">
        {STATIONS.map((label, index) => {
          const state = stations[index];
          const done = state === "done";
          return (
            <li
              key={label}
              className={cn(
                "flex flex-col gap-2",
                index === 0 && "items-start",
                index === 1 && "items-center",
                index === 2 && "items-end",
              )}
            >
              <span
                className={cn(
                  "relative grid place-items-center rounded-full border bg-surface transition-colors duration-150",
                  state === "idle" ? "border-line-strong" : "border-ink",
                )}
                style={{ width: NODE, height: NODE }}
              >
                <motion.span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-ink"
                  initial={false}
                  animate={{ scale: done ? 1 : 0 }}
                  transition={createTransition(reduced, "base", "out")}
                />
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="relative size-3"
                  fill="none"
                  stroke="var(--background)"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <motion.path
                    d="M5 12.5l4.5 4.5L19 7.5"
                    initial={false}
                    animate={{
                      pathLength: done ? 1 : 0,
                      opacity: done ? 1 : 0,
                    }}
                    transition={{
                      ...createTransition(reduced, "base", "out"),
                      delay: done && !reduced ? 0.12 : 0,
                    }}
                  />
                </svg>
              </span>
              <span
                className={cn(
                  "text-sm",
                  state === "idle"
                    ? "text-muted-foreground"
                    : "text-foreground",
                )}
              >
                {label}
                <span className="sr-only">: {STATE_TEXT[state]}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
