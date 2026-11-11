"use client";

import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Chip } from "@/components/flow/chip";
import { ConsoleSweep } from "@/components/flow/console-sweep";
import {
  CalmNotice,
  ErrorNotice,
  type UiError,
} from "@/components/flow/error-notice";
import { StepHeading } from "@/components/flow/step-heading";
import { Button } from "@/components/ui/button";
import { createTransition } from "@/lib/motion";
import { lastQuestionRound } from "@/lib/session/answers";
import {
  MAX_ANSWER_CHARS,
  MAX_ROUNDS,
  type AnswersRequest,
  type Question,
  type RoundRecord,
  type SessionView,
} from "@/lib/session/schemas";

type Draft = Record<string, string[]>;
type Texts = Record<string, string>;

/** Start from the visitor's earlier answers, so editing shows them again. */
function initialDrafts(round: RoundRecord): { draft: Draft; texts: Texts } {
  const draft: Draft = {};
  const texts: Texts = {};
  for (const answer of round.answers ?? []) {
    const question = round.questions.find((q) => q.id === answer.questionId);
    if (!question) continue;
    if (question.type === "free_text")
      texts[question.id] = answer.values[0] ?? "";
    else
      draft[question.id] = answer.youDecide
        ? [round.youDecideLabel]
        : answer.values;
  }
  return { draft, texts };
}

function toRequest(
  round: RoundRecord,
  draft: Draft,
  texts: Texts,
): AnswersRequest["answers"] {
  const answers: AnswersRequest["answers"] = [];
  for (const question of round.questions) {
    if (question.type === "free_text") {
      const text = (texts[question.id] ?? "").trim();
      if (text) answers.push({ questionId: question.id, value: text });
    } else {
      const chosen = draft[question.id] ?? [];
      if (chosen.length > 0) {
        answers.push({
          questionId: question.id,
          value: question.type === "single_choice" ? chosen[0] : chosen,
        });
      }
    }
  }
  return answers;
}

export function ClarifyStep({
  session,
  busy,
  busyLabel,
  error,
  editing,
  onSubmit,
  onSkip,
  onRetry,
  headingRef,
}: {
  session: SessionView;
  busy: boolean;
  /** What is happening while busy, for example "Reading your answers". */
  busyLabel: string;
  error: UiError | null;
  /** True when the visitor came back to change earlier answers. */
  editing: boolean;
  onSubmit: (answers: AnswersRequest["answers"]) => void;
  onSkip: () => void;
  onRetry: () => void;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const round = lastQuestionRound(session.rounds);
  if (!round) return null;
  // Remount when the round changes so the new questions start empty.
  return (
    <ClarifyForm
      key={`${round.round}-${editing ? "edit" : "new"}`}
      round={round}
      session={session}
      busy={busy}
      busyLabel={busyLabel}
      error={error}
      editing={editing}
      onSubmit={onSubmit}
      onSkip={onSkip}
      onRetry={onRetry}
      headingRef={headingRef}
    />
  );
}

function ClarifyForm({
  round,
  session,
  busy,
  busyLabel,
  error,
  editing,
  onSubmit,
  onSkip,
  onRetry,
  headingRef,
}: {
  round: RoundRecord;
  session: SessionView;
  busy: boolean;
  busyLabel: string;
  error: UiError | null;
  editing: boolean;
  onSubmit: (answers: AnswersRequest["answers"]) => void;
  onSkip: () => void;
  onRetry: () => void;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const reduced = useReducedMotion() ?? false;
  const initial = initialDrafts(round);
  const [draft, setDraft] = useState<Draft>(initial.draft);
  const [texts, setTexts] = useState<Texts>(initial.texts);
  const lang = session.detectedLanguage?.code;
  const progress = round.round / MAX_ROUNDS;

  const select = (question: Question, option: string, on: boolean) => {
    setDraft((current) => {
      const had = current[question.id] ?? [];
      if (question.type === "single_choice") {
        return { ...current, [question.id]: on ? [option] : [] };
      }
      // Multi choice: "You decide" is exclusive; other options clear it.
      if (option === round.youDecideLabel) {
        return { ...current, [question.id]: on ? [option] : [] };
      }
      const others = had.filter((value) => value !== round.youDecideLabel);
      return {
        ...current,
        [question.id]: on
          ? [...others, option]
          : others.filter((value) => value !== option),
      };
    });
  };

  const cards = {
    hidden: {},
    show: { transition: { staggerChildren: reduced ? 0 : 0.06 } },
  };
  const card = {
    hidden: { opacity: reduced ? 1 : 0, y: reduced ? 0 : 12 },
    show: {
      opacity: 1,
      y: 0,
      transition: createTransition(reduced, "base", "out"),
    },
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onSubmit(toRequest(round, draft, texts));
      }}
    >
      <div className="flex flex-col gap-3">
        <StepHeading
          ref={headingRef}
          eyebrow={`Step 2 of 4 · Round ${round.round} of ${MAX_ROUNDS}`}
        >
          {editing ? "Change your answers" : "A few questions"}
        </StepHeading>
        <div
          aria-hidden="true"
          data-testid="round-progress"
          className="h-px w-full bg-line-strong"
        >
          <motion.div
            className="h-px origin-left bg-ink"
            initial={false}
            animate={{ width: `${progress * 100}%` }}
            transition={createTransition(reduced, "slow", "out")}
          />
        </div>
      </div>

      {session.understoodGoal && (
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">
            What PromptForge understood
          </p>
          <p lang={lang} className="text-base">
            {session.understoodGoal}
          </p>
        </div>
      )}

      {session.taskType === "non_coding" && (
        <CalmNotice>
          PromptForge works best for coding tasks. You can still continue.
        </CalmNotice>
      )}

      <div className="relative">
        {busy && (
          <>
            <ConsoleSweep />
            <p role="status" className="pb-3 text-sm text-foreground">
              {busyLabel}
            </p>
          </>
        )}
        <motion.ol
          className="flex flex-col gap-4"
          variants={cards}
          initial="hidden"
          animate="show"
          aria-busy={busy}
        >
          {round.questions.map((question, index) => (
            <motion.li
              key={question.id}
              variants={card}
              className="flex flex-col gap-3 rounded-md border border-line bg-raised p-4 sm:p-5"
            >
              <fieldset className="flex min-w-0 flex-col gap-3" disabled={busy}>
                <legend className="flex w-full flex-col gap-1">
                  <span className="flex items-baseline gap-3">
                    <span
                      aria-hidden="true"
                      className="text-sm text-muted-foreground"
                    >
                      {index + 1}
                    </span>
                    <span lang={lang} className="text-base font-medium">
                      {question.text}
                    </span>
                  </span>
                  {question.why && (
                    <span
                      lang={lang}
                      className="pl-6 text-sm text-muted-foreground"
                    >
                      {question.why}
                    </span>
                  )}
                </legend>

                {question.type === "free_text" ? (
                  <div className="flex flex-col gap-1.5 pl-6">
                    <textarea
                      rows={2}
                      lang={lang}
                      maxLength={MAX_ANSWER_CHARS}
                      aria-label={question.text}
                      value={texts[question.id] ?? ""}
                      onChange={(event) =>
                        setTexts((current) => ({
                          ...current,
                          [question.id]: event.target.value,
                        }))
                      }
                      className="console-input block w-full resize-y rounded-sm border border-line bg-background px-3 py-2 font-mono text-sm leading-relaxed text-foreground transition-colors duration-150 outline-none hover:border-line-strong focus:border-line-strong focus-visible:outline-none"
                    />
                    <p className="text-sm text-muted-foreground">
                      Leave it blank to let PromptForge decide.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 pl-6">
                    {question.options.map((option) => {
                      const chosen = (draft[question.id] ?? []).includes(
                        option,
                      );
                      return (
                        <Chip
                          key={option}
                          type={
                            question.type === "single_choice"
                              ? "radio"
                              : "checkbox"
                          }
                          name={question.id}
                          label={option}
                          lang={lang}
                          checked={chosen}
                          onChange={(on) => select(question, option, on)}
                        />
                      );
                    })}
                  </div>
                )}
              </fieldset>
            </motion.li>
          ))}
        </motion.ol>
      </div>

      {error && <ErrorNotice error={error} onRetry={onRetry} />}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        {editing ? (
          <span />
        ) : (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={onSkip}
          >
            Skip questions
          </Button>
        )}
        <Button type="submit" disabled={busy} className="w-full sm:w-auto">
          {editing ? "Save answers" : "Continue"}
        </Button>
      </div>
    </form>
  );
}
