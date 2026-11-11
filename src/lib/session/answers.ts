import {
  MAX_ANSWER_CHARS,
  type AnswersRequest,
  type RoundRecord,
  type StoredAnswer,
} from "@/lib/session/schemas";

export type NormalizedAnswers =
  { ok: true; answers: StoredAnswer[] } | { ok: false; message: string };

/** The latest round that actually asked something. Null if none did. */
export function lastQuestionRound(rounds: RoundRecord[]): RoundRecord | null {
  for (let index = rounds.length - 1; index >= 0; index -= 1) {
    if (rounds[index].questions.length > 0) return rounds[index];
  }
  return null;
}

function toArray(value: string | string[]): string[] {
  return Array.isArray(value) ? value : [value];
}

/**
 * Check a visitor's answers against the questions that were actually asked and
 * turn them into the stored shape. Unanswered questions are simply left out;
 * picking the "You decide" option marks the answer as decided by PromptForge.
 */
export function normalizeAnswers(
  round: RoundRecord,
  request: AnswersRequest["answers"],
): NormalizedAnswers {
  const byId = new Map(
    round.questions.map((question) => [question.id, question]),
  );
  const seen = new Set<string>();
  const answers: StoredAnswer[] = [];

  for (const given of request) {
    const question = byId.get(given.questionId);
    if (!question) {
      return {
        ok: false,
        message: "One of the answers is for a question that was not asked.",
      };
    }
    if (seen.has(question.id)) {
      return { ok: false, message: "A question was answered twice." };
    }
    seen.add(question.id);

    if (question.type === "free_text") {
      const text = toArray(given.value).join(" ").trim();
      if (text.length === 0) continue;
      if (text.length > MAX_ANSWER_CHARS) {
        return {
          ok: false,
          message: `Keep each answer under ${MAX_ANSWER_CHARS} characters.`,
        };
      }
      answers.push({
        questionId: question.id,
        values: [text],
        youDecide: false,
      });
      continue;
    }

    const chosen = toArray(given.value)
      .map((value) => value.trim())
      .filter(Boolean);
    if (chosen.length === 0) continue;
    if (question.type === "single_choice" && chosen.length > 1) {
      return {
        ok: false,
        message: "Pick one option for a single choice question.",
      };
    }
    if (chosen.some((value) => !question.options.includes(value))) {
      return {
        ok: false,
        message: "An answer is not one of the options that were offered.",
      };
    }

    if (chosen.includes(round.youDecideLabel)) {
      answers.push({ questionId: question.id, values: [], youDecide: true });
    } else {
      answers.push({
        questionId: question.id,
        values: [...new Set(chosen)],
        youDecide: false,
      });
    }
  }

  return { ok: true, answers };
}
