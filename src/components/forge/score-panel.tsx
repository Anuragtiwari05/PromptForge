"use client";

import { CircleAlert, Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useState } from "react";
import { ConsoleSweep } from "@/components/flow/console-sweep";
import { Button } from "@/components/ui/button";
import type { Score, Version } from "@/lib/forge/schemas";
import { countUp, createTransition, scoreRing } from "@/lib/motion";

const RING = 56; // radius in viewBox units
const CIRCUMFERENCE = 2 * Math.PI * RING;

/** The overall number counts up from 0 while a thin ring draws around it. */
function ScoreRing({ overall }: { overall: number }) {
  const reduced = useReducedMotion() ?? false;
  const [shown, setShown] = useState(reduced ? overall : 0);

  useEffect(() => {
    const counter = countUp(0, overall, setShown, reduced);
    return () => counter.stop();
  }, [overall, reduced]);

  const ring = scoreRing(overall);

  return (
    <div className="relative size-32 shrink-0" data-testid="score-ring">
      <svg
        viewBox="0 0 128 128"
        className="size-full -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="64"
          cy="64"
          r={RING}
          fill="none"
          stroke="var(--line-strong)"
          strokeWidth="1.5"
        />
        <motion.circle
          cx="64"
          cy="64"
          r={RING}
          fill="none"
          stroke="var(--ink)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          initial={
            reduced ? { pathLength: ring.animate.pathLength } : ring.initial
          }
          animate={ring.animate}
          transition={createTransition(reduced, "slow", "out")}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <p className="flex flex-col items-center leading-none">
          <span
            aria-label={`Score ${overall} out of 100`}
            data-testid="score-value"
            className="text-4xl font-semibold tabular-nums"
          >
            {shown}
          </span>
          <span
            aria-hidden="true"
            className="mt-1 text-sm text-muted-foreground"
          >
            out of 100
          </span>
        </p>
      </div>
    </div>
  );
}

/** One slim bar. Its evidence shows on hover and on keyboard focus. */
function CriterionBar({
  criterion,
  index,
}: {
  criterion: Score["criteria"][number];
  index: number;
}) {
  const reduced = useReducedMotion() ?? false;
  const id = useId();
  return (
    <li className="group relative">
      <div
        tabIndex={0}
        aria-describedby={`${id}-evidence`}
        aria-label={`${criterion.label}: ${criterion.score} out of 10`}
        className="flex flex-col gap-1.5 rounded-sm py-1 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span>{criterion.label}</span>
          <span className="text-muted-foreground tabular-nums">
            {criterion.score}/10
          </span>
        </div>
        <div aria-hidden="true" className="h-px w-full bg-line-strong">
          <motion.div
            className="h-px origin-left bg-ink"
            initial={{ width: reduced ? `${criterion.score * 10}%` : 0 }}
            animate={{ width: `${criterion.score * 10}%` }}
            transition={{
              ...createTransition(reduced, "slow", "out"),
              delay: reduced ? 0 : 0.2 + index * 0.05,
            }}
          />
        </div>
      </div>
      <p
        id={`${id}-evidence`}
        className="mt-1 hidden text-sm text-muted-foreground group-focus-within:block group-hover:block"
      >
        {criterion.evidence}
      </p>
    </li>
  );
}

/**
 * The score panel: the number and ring, up to eight bars with evidence, any
 * hard check that failed, and up to three suggestions with an Apply button.
 */
export function ScorePanel({
  version,
  scoring,
  scoreFailed,
  busy,
  onApply,
  onScoreAgain,
}: {
  version: Version | null;
  /** The judge is running for this version. */
  scoring: boolean;
  /** Scoring failed for this version. */
  scoreFailed: boolean;
  busy: boolean;
  onApply: (instruction: string) => void;
  onScoreAgain: () => void;
}) {
  const score = version?.score ?? null;
  const failed = version?.checks.filter((c) => !c.passed) ?? [];

  return (
    <aside
      aria-label="Score"
      className="flex flex-col gap-5 rounded-md border border-line bg-raised p-4 sm:p-5"
    >
      <h3 className="text-base font-semibold">Score</h3>

      {!version && (
        <p className="text-sm text-muted-foreground">
          The score appears once the prompt is written.
        </p>
      )}

      {version && !score && (
        <div className="relative flex flex-col gap-3 text-sm">
          {scoring ? (
            <>
              <ConsoleSweep />
              <p role="status" className="pt-3">
                Scoring the prompt
              </p>
            </>
          ) : (
            <>
              <p className="text-muted-foreground">
                {scoreFailed
                  ? "The score isn't available right now. The prompt is saved."
                  : "This version hasn't been scored."}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={onScoreAgain}
              >
                Score again
              </Button>
            </>
          )}
        </div>
      )}

      {score && version && (
        <>
          <div
            key={`${version.number}-${score.overall}`}
            className="flex items-center gap-5"
          >
            <ScoreRing overall={score.overall} />
            <p className="text-sm text-muted-foreground">
              Version {version.number}
            </p>
          </div>

          <ul aria-label="Score by criterion" className="flex flex-col gap-1">
            {score.criteria.map((criterion, index) => (
              <CriterionBar
                key={`${version.number}-${criterion.key}`}
                criterion={criterion}
                index={index}
              />
            ))}
          </ul>
        </>
      )}

      {version && (
        <div className="flex flex-col gap-2 text-sm">
          {failed.length === 0 ? (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Check
                aria-hidden="true"
                className="size-4 shrink-0"
                strokeWidth={3}
              />
              All {version.checks.length} checks passed
            </p>
          ) : (
            <ul aria-label="Failed checks" className="flex flex-col gap-2">
              {failed.map((check) => (
                <li
                  key={check.id}
                  className="flex items-start gap-2 text-fault"
                >
                  <CircleAlert
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                  />
                  <span>
                    <span className="font-medium">
                      Check failed: {check.label}.
                    </span>{" "}
                    {check.detail}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {score && score.suggestions.length > 0 && (
        <div className="flex flex-col gap-3">
          <h4 className="text-sm font-medium">Suggestions</h4>
          <ul className="flex flex-col gap-3">
            {score.suggestions.map((suggestion) => (
              <li
                key={suggestion.title}
                className="flex flex-col gap-2 rounded-sm border border-line bg-background p-3"
              >
                <p className="text-sm font-medium">{suggestion.title}</p>
                <p className="text-sm text-muted-foreground">
                  {suggestion.instruction}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  disabled={busy}
                  aria-label={`Apply: ${suggestion.title}`}
                  onClick={() =>
                    onApply(
                      `${suggestion.title}. ${suggestion.instruction}`.slice(
                        0,
                        500,
                      ),
                    )
                  }
                >
                  Apply
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
