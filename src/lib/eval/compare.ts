import type { CaseMetrics } from "@/lib/eval/types";

/** A score that falls by more than this many points is a regression. */
export const SCORE_DROP_LIMIT = 5;
/** Coverage that falls by more than this many percentage points is a regression. */
export const COVERAGE_DROP_LIMIT = 0.1;

export interface CaseComparison {
  caseId: string;
  name: string;
  a: CaseMetrics | null;
  b: CaseMetrics | null;
  /** B minus A. Null when either side has no value. */
  scoreChange: number | null;
  /** B minus A, as a fraction (0.1 is 10 percentage points). */
  coverageChange: number | null;
  regression: boolean;
  /** Why it is flagged, in words. */
  reasons: string[];
}

/**
 * Compare one case between a run A (the baseline) and a run B (the change).
 * It is a regression when the score drops by more than 5 points, or coverage
 * drops by more than 10 percentage points, or a case that worked in A failed
 * in B.
 */
export function compareCase(
  a: CaseMetrics | null,
  b: CaseMetrics | null,
): CaseComparison {
  const base = a ?? b;
  const reasons: string[] = [];

  // Rounded, so a drop of exactly 10 points is not pushed over the limit by
  // floating point noise (0.7 - 0.8 is -0.10000000000000009).
  const scoreChange =
    a?.score != null && b?.score != null
      ? Math.round((b.score - a.score) * 10) / 10
      : null;
  const coverageChange =
    a?.coverage != null && b?.coverage != null
      ? Math.round((b.coverage - a.coverage) * 10000) / 10000
      : null;

  if (scoreChange !== null && scoreChange < -SCORE_DROP_LIMIT) {
    reasons.push(`score dropped ${Math.abs(round(scoreChange))} points`);
  }
  if (coverageChange !== null && coverageChange < -COVERAGE_DROP_LIMIT) {
    reasons.push(
      `coverage dropped ${Math.abs(Math.round(coverageChange * 100))}%`,
    );
  }
  if (a?.status === "ok" && b?.status === "failed") {
    reasons.push("the case failed to run");
  }

  return {
    caseId: base?.caseId ?? "",
    name: base?.name ?? "",
    a,
    b,
    scoreChange,
    coverageChange,
    regression: reasons.length > 0,
    reasons,
  };
}

const round = (value: number) => Math.round(value * 10) / 10;

/** Compare two runs case by case, in the order of run A (then any new cases). */
export function compareRuns(
  a: CaseMetrics[],
  b: CaseMetrics[],
): CaseComparison[] {
  const ids = [...new Set([...a, ...b].map((c) => c.caseId))];
  return ids.map((id) =>
    compareCase(
      a.find((c) => c.caseId === id) ?? null,
      b.find((c) => c.caseId === id) ?? null,
    ),
  );
}
