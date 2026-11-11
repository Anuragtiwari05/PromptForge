import type { RoundRecord } from "@/lib/session/schemas";

/**
 * Anything still unknown becomes an explicit assumption, written in the
 * visitor's own language because it is built from the questions that were
 * asked and the model's own lines.
 *
 *  - Normal: the latest round's assumptions, plus every question that was left
 *    unanswered or answered with "You decide".
 *  - Skipped: the latest round's assumptions, plus everything it listed as
 *    missing.
 *
 * It is always rebuilt from the stored rounds, so editing answers cannot leave
 * stale assumptions behind.
 */
export function buildAssumptions(args: {
  rounds: RoundRecord[];
  skipped: boolean;
}): string[] {
  const { rounds, skipped } = args;
  const latest = rounds.at(-1);
  const items = [...(latest?.assumptions ?? [])];

  if (skipped) {
    items.push(...(latest?.missingInfo ?? []));
  } else {
    for (const round of rounds) {
      const answers = new Map(
        (round.answers ?? []).map((a) => [a.questionId, a]),
      );
      for (const question of round.questions) {
        const answer = answers.get(question.id);
        const unknown =
          !answer || answer.youDecide || answer.values.length === 0;
        if (unknown) items.push(`${question.text} ${round.youDecideLabel}`);
      }
    }
  }

  const seen = new Set<string>();
  return items
    .map((item) => item.trim())
    .filter((item) => {
      const key = item.normalize("NFKC").toLowerCase();
      if (item.length === 0 || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
