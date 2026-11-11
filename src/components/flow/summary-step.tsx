"use client";

import { Check } from "lucide-react";
import {
  CalmNotice,
  ErrorNotice,
  type UiError,
} from "@/components/flow/error-notice";
import { StepHeading } from "@/components/flow/step-heading";
import { Button } from "@/components/ui/button";
import {
  TARGET_INFO,
  type RoundRecord,
  type SessionView,
} from "@/lib/session/schemas";

function answerText(
  round: RoundRecord,
  questionId: string,
): { text: string; decided: boolean } | null {
  const answer = round.answers?.find((a) => a.questionId === questionId);
  if (!answer) return null;
  if (answer.youDecide) return { text: round.youDecideLabel, decided: true };
  if (answer.values.length === 0) return null;
  return { text: answer.values.join(", "), decided: false };
}

/**
 * The ready summary: what PromptForge understood, the visitor's answers, the
 * assumptions, the detected language and the chosen tool. This is where
 * generation will plug in in a later phase, so there is no Forge button yet.
 */
export function SummaryStep({
  session,
  busy,
  error,
  hasQuestions,
  onForge,
  onEditAnswers,
  onChangeTool,
  onRetry,
  headingRef,
  reviewing = false,
}: {
  session: SessionView;
  busy: boolean;
  error: UiError | null;
  hasQuestions: boolean;
  onForge: () => void;
  onEditAnswers: () => void;
  onChangeTool: () => void;
  onRetry: () => void;
  headingRef: React.Ref<HTMLHeadingElement>;
  /** A prompt already exists: show this as a read-only look back, with a way to return to it. */
  reviewing?: boolean;
}) {
  const lang = session.detectedLanguage?.code;
  const tool = session.target ? TARGET_INFO[session.target] : null;
  const asked = session.rounds.filter((round) => round.questions.length > 0);

  return (
    <div className="flex flex-col gap-6">
      <StepHeading ref={headingRef} eyebrow="Step 4 of 4">
        Here&apos;s what PromptForge understood
      </StepHeading>

      {session.taskType === "non_coding" && (
        <CalmNotice>
          PromptForge works best for coding tasks. You can still continue.
        </CalmNotice>
      )}

      <dl className="flex flex-col divide-y divide-line rounded-md border border-line bg-raised">
        <Row label="Your goal">
          <span lang={lang}>
            {session.understoodGoal ?? session.originalInput}
          </span>
        </Row>

        <Row label="Language">
          {session.detectedLanguage
            ? `${session.detectedLanguage.name} (${session.detectedLanguage.script} script)`
            : "Not detected"}
        </Row>

        <Row label="AI tool">
          {tool ? (
            <span className="flex flex-col gap-0.5">
              <span className="inline-flex items-center gap-2">
                <Check aria-hidden="true" className="size-4" strokeWidth={3} />
                {tool.name}
              </span>
              <span className="text-sm text-muted-foreground">
                {tool.description}
              </span>
            </span>
          ) : (
            "Not chosen"
          )}
        </Row>

        <Row label="Your answers">
          {asked.length === 0 ? (
            <span className="text-muted-foreground">
              No questions were needed.
            </span>
          ) : (
            <ul className="flex flex-col gap-3">
              {asked.flatMap((round) =>
                round.questions.map((question) => {
                  const given = answerText(round, question.id);
                  return (
                    <li key={question.id} className="flex flex-col gap-0.5">
                      <span
                        lang={lang}
                        className="text-sm text-muted-foreground"
                      >
                        {question.text}
                      </span>
                      {given ? (
                        <span lang={lang}>
                          {given.text}
                          {given.decided && (
                            <span className="text-sm text-muted-foreground">
                              {" "}
                              · left to PromptForge
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Not answered
                        </span>
                      )}
                    </li>
                  );
                }),
              )}
            </ul>
          )}
        </Row>

        <Row label="Assumptions">
          {session.assumptions.length === 0 ? (
            <span className="text-muted-foreground">None.</span>
          ) : (
            <ul className="flex list-disc flex-col gap-1.5 pl-5">
              {session.assumptions.map((assumption) => (
                <li key={assumption} lang={lang}>
                  {assumption}
                </li>
              ))}
            </ul>
          )}
        </Row>
      </dl>

      {error && <ErrorNotice error={error} onRetry={onRetry} />}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button
          type="button"
          disabled={busy}
          onClick={onForge}
          className="w-full sm:w-auto"
        >
          {reviewing ? "Back to prompt" : "Forge prompt"}
        </Button>
        {!reviewing && hasQuestions && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onEditAnswers}
          >
            Edit answers
          </Button>
        )}
        {!reviewing && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onChangeTool}
          >
            Change tool
          </Button>
        )}
      </div>
    </div>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5 p-4 sm:grid-cols-[10rem_1fr] sm:gap-4 sm:p-5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-base">{children}</dd>
    </div>
  );
}
