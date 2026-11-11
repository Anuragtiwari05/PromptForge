"use client";

import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useId, useState } from "react";
import {
  CalmNotice,
  ErrorNotice,
  type UiError,
} from "@/components/flow/error-notice";
import { StepHeading } from "@/components/flow/step-heading";
import { Button } from "@/components/ui/button";
import { createSpring, createTransition, PRESS } from "@/lib/motion";
import {
  TARGET_INFO,
  TARGETS,
  type SessionView,
  type Target,
} from "@/lib/session/schemas";
import { cn } from "@/lib/utils";

const FALLBACK_QUESTION = "Which AI tool will you use to build this?";

/**
 * The last question of Clarify: which AI tool will the visitor use. The
 * heading is the question in the visitor's own language, and the six cards
 * are real radio buttons, so arrow keys and Space work.
 */
export function TargetStep({
  session,
  busy,
  error,
  hasQuestions,
  changing,
  onSubmit,
  onBack,
  onEditAnswers,
  onRetry,
  headingRef,
}: {
  session: SessionView;
  busy: boolean;
  error: UiError | null;
  /** Whether any questions were asked, so there is something to go back to. */
  hasQuestions: boolean;
  /** True when changing the tool from the ready screen. */
  changing: boolean;
  onSubmit: (target: Target) => void;
  onBack: () => void;
  onEditAnswers: () => void;
  onRetry: () => void;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const reduced = useReducedMotion() ?? false;
  const [selected, setSelected] = useState<Target | null>(session.target);
  const groupName = useId();
  const latest = session.rounds.at(-1);
  const question = latest?.targetQuestionText || FALLBACK_QUESTION;
  const lang = latest?.targetQuestionText
    ? session.detectedLanguage?.code
    : "en";

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (selected && !busy) onSubmit(selected);
      }}
    >
      <StepHeading ref={headingRef} lang={lang} eyebrow="Step 3 of 4">
        {question}
      </StepHeading>

      {session.taskType === "non_coding" && (
        <CalmNotice>
          PromptForge works best for coding tasks. You can still continue.
        </CalmNotice>
      )}

      <fieldset disabled={busy} className="min-w-0">
        <legend className="sr-only">AI tool</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {TARGETS.map((target) => {
            const info = TARGET_INFO[target];
            const isSelected = selected === target;
            return (
              <motion.label
                key={target}
                whileTap={busy || reduced ? undefined : PRESS.button}
                transition={createSpring(reduced, "snappy")}
                className={cn(
                  "relative flex cursor-pointer items-start gap-3 rounded-md border p-4",
                  "transition-[background-color,border-color] duration-150 ease-out-expo",
                  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
                  isSelected
                    ? "border-ink bg-raised"
                    : "border-line bg-raised hover:border-line-strong",
                )}
              >
                <input
                  type="radio"
                  name={groupName}
                  value={target}
                  checked={isSelected}
                  onChange={() => setSelected(target)}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                    "transition-colors duration-150",
                    isSelected
                      ? "border-ink bg-ink text-background"
                      : "border-line-strong",
                  )}
                >
                  <motion.span
                    initial={false}
                    animate={{ scale: isSelected ? 1 : 0 }}
                    transition={createTransition(reduced, "fast", "out")}
                    className="grid place-items-center"
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </motion.span>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-base font-medium">{info.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {info.description}
                  </span>
                </span>
              </motion.label>
            );
          })}
        </div>
      </fieldset>

      {error && <ErrorNotice error={error} onRetry={onRetry} />}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row">
          {changing ? (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={onBack}
            >
              Cancel
            </Button>
          ) : (
            hasQuestions && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={onEditAnswers}
              >
                Edit answers
              </Button>
            )
          )}
        </div>
        <Button
          type="submit"
          disabled={busy || !selected}
          className="w-full sm:w-auto"
        >
          Continue
        </Button>
      </div>
    </form>
  );
}
