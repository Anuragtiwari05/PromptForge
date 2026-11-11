import {
  CRITERIA,
  type CriterionKey,
  type Score,
  type Suggestion,
} from "@/lib/forge/schemas";

/** One criterion as the judge returns it: 0 to 10 and a one-line evidence note. */
export interface JudgedCriterion {
  score: number;
  evidence: string;
}

export type JudgedCriteria = Record<CriterionKey, JudgedCriterion>;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * The overall score, 0 to 100, calculated here and never by a model:
 * the sum over criteria of weight times score out of 10. Weights sum to 100.
 */
export function computeOverall(
  criteria: Record<CriterionKey, { score: number }>,
): number {
  const total = CRITERIA.reduce(
    (sum, criterion) =>
      sum +
      criterion.weight *
        (clamp(criteria[criterion.key]?.score ?? 0, 0, 10) / 10),
    0,
  );
  return Math.round(total);
}

/** Turn the judge's answer into the stored score. Keeps at most 3 suggestions. */
export function buildScore(
  criteria: JudgedCriteria,
  suggestions: Suggestion[],
): Score {
  return {
    overall: computeOverall(criteria),
    criteria: CRITERIA.map((criterion) => ({
      key: criterion.key,
      label: criterion.label,
      weight: criterion.weight,
      score: clamp(Math.round(criteria[criterion.key].score), 0, 10),
      evidence: criteria[criterion.key].evidence.trim(),
    })),
    suggestions: suggestions
      .map((s) => ({
        title: s.title.trim(),
        instruction: s.instruction.trim(),
      }))
      .filter((s) => s.title && s.instruction)
      .slice(0, 3),
  };
}
