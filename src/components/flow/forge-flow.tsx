"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ClarifyStep } from "@/components/flow/clarify-step";
import { DescribeStep } from "@/components/flow/describe-step";
import type { UiError } from "@/components/flow/error-notice";
import { SummaryStep } from "@/components/flow/summary-step";
import { GenerateView } from "@/components/forge/generate-view";
import type { StationStates } from "@/components/pet-track";
import { TargetStep } from "@/components/flow/target-step";
import { GO_BACK_EVENT, RESTART_EVENT } from "@/components/back-button";
import { SavedCopy } from "@/components/history/saved-copy";
import { Button } from "@/components/ui/button";
import type { HistoryEntry } from "@/lib/history/store";
import { OPEN_HISTORY_EVENT } from "@/lib/history/use-history";
import {
  ApiError,
  createSession,
  fetchSession,
  sendAnswers,
  sendEdit,
  sendSkip,
  sendTarget,
} from "@/lib/client/api";
import {
  clearStoredSession,
  loadStoredSession,
  saveStoredSession,
} from "@/lib/client/session-storage";
import { useTurnstile } from "@/lib/client/use-turnstile";
import { createTransition, stepSlide } from "@/lib/motion";
import { lastQuestionRound } from "@/lib/session/answers";
import type {
  AnswersRequest,
  SessionResponse,
  SessionView,
  Target,
} from "@/lib/session/schemas";

type Busy = null | "create" | "answers" | "skip" | "target" | "edit";

const BUSY_LABEL: Record<Exclude<Busy, null>, string> = {
  create: "Reading your idea",
  answers: "Reading your answers",
  skip: "Skipping the questions",
  target: "Saving your choice",
  edit: "Opening your answers",
};

const SESSION_GONE: UiError = {
  message:
    "That session has ended. Describe your idea again to start a new one.",
  retryable: false,
};

function toUiError(error: unknown): UiError {
  if (error instanceof ApiError) {
    return { message: error.message, retryable: error.retryable };
  }
  return {
    message: "Something went wrong. Try again in a moment.",
    retryable: true,
  };
}

/** Which step a session is on. Changing the tool reopens the tool step. */
function stepFor(
  session: SessionView | null,
  changingTool: boolean,
  forging = false,
): "describe" | "clarify" | "target" | "summary" | "generate" {
  if (!session) return "describe";
  switch (session.status) {
    case "clarifying":
      return "clarify";
    case "choosing_target":
      return "target";
    case "ready":
      if (forging) return "generate";
      return changingTool ? "target" : "summary";
    default:
      // generating and generated
      return "generate";
  }
}

/** True when the visitor came back to a round they already answered. */
function isEditing(session: SessionView | null): boolean {
  if (!session || session.status !== "clarifying") return false;
  return lastQuestionRound(session.rounds)?.answers !== undefined;
}

function stepKey(
  session: SessionView | null,
  changingTool: boolean,
  forging = false,
): string {
  const step = stepFor(session, changingTool, forging);
  if (step !== "clarify" || !session) return step;
  const round = lastQuestionRound(session.rounds);
  return `clarify-${round?.round ?? 0}${isEditing(session) ? "-edit" : ""}`;
}

/**
 * The describe, clarify, choose a tool and ready flow. Holds the session in
 * the browser (id and token in localStorage) so a refresh resumes it, and
 * never clears what the visitor typed when something goes wrong.
 */
export function ForgeFlow({
  onStations,
  voiceMaxSeconds,
}: {
  /** How long one voice recording may last, from the server settings. */
  voiceMaxSeconds: number;
  /** Lets the PET track at the top of the panel follow the generation. */
  onStations?: (stations: StationStates) => void;
}) {
  const reduced = useReducedMotion() ?? false;
  const { containerRef, getToken } = useTurnstile();

  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<SessionView | null>(null);
  // The token is also kept in state so the generate step can receive it.
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  // True once Forge prompt was pressed on the summary.
  const [forging, setForging] = useState(false);
  const [idea, setIdea] = useState("");
  const [context, setContext] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<UiError | null>(null);
  const [changingTool, setChangingTool] = useState(false);
  const [direction, setDirection] = useState<1 | -1>(1);
  // A History entry whose session is gone, shown read-only.
  const [savedCopy, setSavedCopy] = useState<HistoryEntry | null>(null);
  // Looking back at the summary after a prompt was made (Back from the result).
  const [reviewing, setReviewing] = useState(false);
  // A prompt is being written or scored, so Back waits.
  const [generating, setGenerating] = useState(false);

  const token = useRef<string | null>(null);
  // The last request, so "Try again" can repeat it with the same input.
  const retry = useRef<{
    kind: Exclude<Busy, null>;
    action: () => Promise<SessionResponse>;
    options: { direction: 1 | -1; changingTool?: boolean };
  } | null>(null);
  const focusNextHeading = useRef(false);

  // Move focus to the new step's heading once it has mounted.
  const headingRef = useCallback((element: HTMLHeadingElement | null) => {
    if (element && focusNextHeading.current) {
      focusNextHeading.current = false;
      element.focus();
    }
  }, []);

  // Resume the current session after a refresh.
  useEffect(() => {
    const stored = loadStoredSession();
    let cancelled = false;
    // Every state change below happens in a callback, once the check is done.
    const restoring: Promise<SessionResponse | null> = stored
      ? fetchSession(stored.id, stored.token)
      : Promise.resolve(null);
    restoring
      .then((response) => {
        if (cancelled || !response || !stored) return;
        token.current = stored.token;
        setSessionToken(stored.token);
        setSession(response.session);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof ApiError && caught.code === "not_found") {
          clearStoredSession();
        } else {
          setError({
            message:
              "Your last session couldn't be restored just now. You can start a new one.",
            retryable: false,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // History asked to open an entry: the full session when the server still has
  // it, otherwise the copy saved in this browser.
  useEffect(() => {
    let latest = 0;
    const onOpen = (event: Event) => {
      const entry = (event as CustomEvent<HistoryEntry>).detail;
      const ticket = ++latest;
      setError(null);
      fetchSession(entry.sessionId, entry.token)
        .then((response) => {
          if (ticket !== latest) return;
          token.current = entry.token;
          setSessionToken(entry.token);
          saveStoredSession({ id: entry.sessionId, token: entry.token });
          focusNextHeading.current = true;
          setSavedCopy(null);
          setForging(false);
          setChangingTool(false);
          setDirection(1);
          setSession(response.session);
        })
        .catch(() => {
          if (ticket !== latest) return;
          focusNextHeading.current = true;
          setDirection(1);
          setSavedCopy(entry);
        });
    };
    window.addEventListener(OPEN_HISTORY_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_HISTORY_EVENT, onOpen);
  }, []);

  const apply = useCallback(
    (next: SessionView, nextDirection: 1 | -1, nextChangingTool = false) => {
      if (stepKey(next, nextChangingTool) !== stepKey(session, changingTool)) {
        focusNextHeading.current = true;
      }
      setDirection(nextDirection);
      setChangingTool(nextChangingTool);
      setSession(next);
    },
    [session, changingTool],
  );

  /** Run one request, keeping what the visitor typed and offering a retry. */
  const run = useCallback(
    async (
      kind: Exclude<Busy, null>,
      action: () => Promise<SessionResponse>,
      options: { direction: 1 | -1; changingTool?: boolean },
    ) => {
      retry.current = { kind, action, options };
      setBusy(kind);
      setError(null);
      try {
        const response = await action();
        if (response.token) {
          token.current = response.token;
          setSessionToken(response.token);
          saveStoredSession({ id: response.session.id, token: response.token });
        }
        apply(
          response.session,
          options.direction,
          options.changingTool ?? false,
        );
      } catch (caught) {
        if (
          caught instanceof ApiError &&
          caught.code === "not_found" &&
          session
        ) {
          // The session no longer exists on the server. Start fresh, keep the text.
          clearStoredSession();
          token.current = null;
          setSessionToken(null);
          setForging(false);
          setSession(null);
          setChangingTool(false);
          setError(SESSION_GONE);
        } else {
          setError(toUiError(caught));
        }
      } finally {
        setBusy(null);
      }
    },
    [apply, session],
  );

  const submitIdea = useCallback(() => {
    void run(
      "create",
      async () =>
        createSession({
          input: idea.trim(),
          context: context.trim() || undefined,
          turnstileToken: await getToken(),
        }),
      { direction: 1 },
    );
  }, [run, idea, context, getToken]);

  const withSession = useCallback(
    (
      kind: Exclude<Busy, null>,
      call: (id: string, token: string) => Promise<SessionResponse>,
      options: { direction: 1 | -1; changingTool?: boolean },
    ) => {
      if (!session || !token.current) return;
      const id = session.id;
      const current = token.current;
      void run(kind, () => call(id, current), options);
    },
    [run, session],
  );

  const submitAnswers = (answers: AnswersRequest["answers"]) =>
    withSession("answers", (id, t) => sendAnswers(id, t, answers), {
      direction: 1,
    });
  const skip = () => withSession("skip", sendSkip, { direction: 1 });
  const chooseTarget = (target: Target) =>
    withSession("target", (id, t) => sendTarget(id, t, target), {
      direction: 1,
    });
  const editAnswers = () => withSession("edit", sendEdit, { direction: -1 });

  const startOver = () => {
    clearStoredSession();
    token.current = null;
    setSessionToken(null);
    setForging(false);
    focusNextHeading.current = true;
    setDirection(-1);
    setSession(null);
    setSavedCopy(null);
    setReviewing(false);
    setChangingTool(false);
    setError(null);
  };

  const hasPrompt = (session?.versions.length ?? 0) > 0;
  const inReview = reviewing && hasPrompt && !savedCopy;
  const step = savedCopy
    ? "saved"
    : inReview
      ? "summary"
      : stepFor(session, changingTool, forging);
  const key = loading
    ? "loading"
    : savedCopy
      ? `saved-${savedCopy.sessionId}`
      : inReview
        ? `review-${session?.id}`
        : step === "generate"
          ? `generate-${session?.id}`
          : stepKey(session, changingTool, forging);
  const hasQuestions =
    session?.rounds.some((r) => r.questions.length > 0) ?? false;
  const motionProps = stepSlide(direction, reduced);
  const transition = createTransition(reduced, "base", "out");

  const onRetry = () => {
    const last = retry.current;
    if (last) void run(last.kind, last.action, last.options);
  };

  // Back goes one step toward the idea: result, summary, tool, questions, idea.
  // The result's Back is a look at the summary, since a made prompt cannot be unmade.
  const canGoBack =
    !loading &&
    !savedCopy &&
    step !== "describe" &&
    busy === null &&
    !generating;
  const goBack = () => {
    if (!canGoBack) return;
    focusNextHeading.current = true;
    setDirection(-1);
    setError(null);
    if (inReview) {
      setReviewing(false);
      return;
    }
    switch (step) {
      case "generate":
        setReviewing(true);
        return;
      case "summary":
        setChangingTool(true);
        return;
      case "target":
        if (hasQuestions) editAnswers();
        else startOver();
        return;
      case "clarify":
        startOver();
        return;
    }
  };

  // The browser's and the phone's back button do the same as the Back button.
  // One history entry is kept while the visitor is past the first step; pressing
  // back uses it up, and a new one is added after the step changes.
  const goBackRef = useRef(goBack);
  useEffect(() => {
    goBackRef.current = goBack;
  });
  // The header's back arrow: step back here if possible, otherwise let it leave the page.
  const handleHeaderBack = () => {
    if (loading) return true;
    if (savedCopy) {
      startOver();
      return true;
    }
    if (step === "describe") return false;
    goBack();
    return true;
  };
  const headerBackRef = useRef(handleHeaderBack);
  useEffect(() => {
    headerBackRef.current = handleHeaderBack;
  });
  useEffect(() => {
    const onHeaderBack = (event: Event) => {
      const detail = (event as CustomEvent<{ handled: boolean }>).detail;
      detail.handled = headerBackRef.current();
    };
    window.addEventListener(GO_BACK_EVENT, onHeaderBack);
    return () => window.removeEventListener(GO_BACK_EVENT, onHeaderBack);
  }, []);

  // The header's Restart: back to the start page, whatever the step.
  const restartRef = useRef(startOver);
  useEffect(() => {
    restartRef.current = startOver;
  });
  useEffect(() => {
    const onRestart = () => restartRef.current();
    window.addEventListener(RESTART_EVENT, onRestart);
    return () => window.removeEventListener(RESTART_EVENT, onRestart);
  }, []);

  const sentinel = useRef(false);
  const [pops, setPops] = useState(0);
  const pastFirstStep = !loading && step !== "describe" && step !== "saved";
  useEffect(() => {
    if (pastFirstStep && !sentinel.current) {
      window.history.pushState({ promptforge: "step" }, "");
      sentinel.current = true;
    }
  }, [pastFirstStep, step, pops]);
  useEffect(() => {
    const onPop = () => {
      sentinel.current = false;
      goBackRef.current();
      setPops((count) => count + 1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return (
    <div className="flex flex-col gap-6">
      {/* The invisible Turnstile widget lives here. */}
      <div
        ref={containerRef}
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 left-0 size-0 overflow-hidden"
      />

      <AnimatePresence mode="wait" initial={false} custom={direction}>
        <motion.div
          key={key}
          initial={motionProps.initial}
          animate={motionProps.animate}
          exit={motionProps.exit}
          transition={transition}
        >
          {loading && (
            <div aria-busy="true" className="min-h-64">
              <span className="sr-only" role="status">
                Loading
              </span>
            </div>
          )}

          {!loading && savedCopy && (
            <SavedCopy entry={savedCopy} headingRef={headingRef} />
          )}

          {!loading && step === "describe" && (
            <DescribeStep
              idea={idea}
              context={context}
              onIdeaChange={setIdea}
              onContextChange={setContext}
              onSubmit={submitIdea}
              busy={busy === "create"}
              error={error}
              headingRef={headingRef}
              voiceMaxSeconds={voiceMaxSeconds}
            />
          )}

          {!loading && step === "clarify" && session && (
            <ClarifyStep
              session={session}
              busy={busy !== null}
              busyLabel={busy ? BUSY_LABEL[busy] : ""}
              error={error}
              editing={isEditing(session)}
              onSubmit={submitAnswers}
              onSkip={skip}
              onRetry={onRetry}
              headingRef={headingRef}
            />
          )}

          {!loading && step === "target" && session && (
            <TargetStep
              session={session}
              busy={busy !== null}
              error={error}
              hasQuestions={hasQuestions}
              changing={changingTool}
              onSubmit={chooseTarget}
              onBack={() => {
                focusNextHeading.current = true;
                setDirection(-1);
                setChangingTool(false);
                setError(null);
              }}
              onEditAnswers={editAnswers}
              onRetry={onRetry}
              headingRef={headingRef}
            />
          )}

          {!loading && step === "summary" && session && (
            <SummaryStep
              session={session}
              busy={busy !== null}
              error={error}
              hasQuestions={hasQuestions}
              reviewing={inReview}
              onForge={() => {
                focusNextHeading.current = true;
                setDirection(1);
                setError(null);
                if (inReview) setReviewing(false);
                else setForging(true);
              }}
              onEditAnswers={editAnswers}
              onChangeTool={() => {
                focusNextHeading.current = true;
                setDirection(-1);
                setError(null);
                setChangingTool(true);
              }}
              onRetry={onRetry}
              headingRef={headingRef}
            />
          )}
          {!loading && step === "generate" && session && sessionToken && (
            <GenerateView
              session={session}
              token={sessionToken}
              autoStart={forging && session.status === "ready"}
              onSession={setSession}
              onStations={onStations}
              onBusy={setGenerating}
              headingRef={headingRef}
            />
          )}
        </motion.div>
      </AnimatePresence>

      {(savedCopy || (session && step !== "describe")) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy !== null}
            onClick={startOver}
          >
            Start over
          </Button>
        </div>
      )}
    </div>
  );
}
