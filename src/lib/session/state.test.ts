import { describe, expect, it } from "vitest";
import { SESSION_STATUSES, type SessionStatus } from "@/lib/session/schemas";
import {
  canEditAnswers,
  InvalidTransitionError,
  transition,
  type SessionEvent,
  type TransitionContext,
} from "@/lib/session/state";

const EVENTS: SessionEvent[] = [
  "start_with_questions",
  "start_without_questions",
  "next_round",
  "finish_clarifying",
  "skip",
  "choose_target",
  "edit_answers",
  "change_target",
  "start_generating",
  "generation_succeeded",
  "generation_failed",
];

const ctx: TransitionContext = {
  clarifyRound: 1,
  hasQuestions: true,
  hasVersions: false,
  generationStale: false,
};

/** Every allowed transition, written out by hand. Anything else must be refused. */
const ALLOWED: Array<[SessionStatus, SessionEvent, SessionStatus]> = [
  ["collecting", "start_with_questions", "clarifying"],
  ["collecting", "start_without_questions", "choosing_target"],
  ["clarifying", "next_round", "clarifying"],
  ["clarifying", "finish_clarifying", "choosing_target"],
  ["collecting", "skip", "choosing_target"],
  ["clarifying", "skip", "choosing_target"],
  ["choosing_target", "choose_target", "ready"],
  ["choosing_target", "edit_answers", "clarifying"],
  ["ready", "edit_answers", "clarifying"],
  ["ready", "change_target", "choosing_target"],
  ["ready", "start_generating", "generating"],
  ["generated", "start_generating", "generating"],
  ["generating", "generation_succeeded", "generated"],
  // With no saved version a failed generation goes back to ready.
  ["generating", "generation_failed", "ready"],
];

describe("session state machine", () => {
  it.each(ALLOWED)("%s + %s -> %s", (from, event, to) => {
    expect(transition(from, event, ctx)).toEqual({ ok: true, status: to });
  });

  it("refuses every other status and event combination", () => {
    const allowed = new Set(ALLOWED.map(([from, event]) => `${from}/${event}`));
    let refused = 0;
    for (const from of SESSION_STATUSES) {
      for (const event of EVENTS) {
        if (allowed.has(`${from}/${event}`)) continue;
        const result = transition(from, event, ctx);
        expect(result.ok, `${from} + ${event} should be refused`).toBe(false);
        if (!result.ok) {
          expect(result.error).toBeInstanceOf(InvalidTransitionError);
          expect(result.error.from).toBe(from);
          expect(result.error.event).toBe(event);
        }
        refused += 1;
      }
    }
    // 6 statuses x 11 events = 66 combinations, 14 of them allowed.
    expect(refused).toBe(52);
  });

  it("allows at most 2 rounds of questions", () => {
    expect(
      transition("clarifying", "next_round", {
        clarifyRound: 1,
        hasQuestions: true,
      }).ok,
    ).toBe(true);
    const third = transition("clarifying", "next_round", {
      clarifyRound: 2,
      hasQuestions: true,
    });
    expect(third.ok).toBe(false);
    expect(!third.ok && third.error.message).toContain("at most 2 rounds");
  });

  it("only lets answers be edited when there were questions", () => {
    const none = transition("ready", "edit_answers", {
      clarifyRound: 1,
      hasQuestions: false,
    });
    expect(none.ok).toBe(false);
    expect(!none.ok && none.error.message).toBe(
      "There are no answers to edit.",
    );
  });

  it("explains a refusal in plain words", () => {
    const result = transition("ready", "choose_target", ctx);
    expect(!result.ok && result.error.message).toBe(
      "Cannot choose target while ready.",
    );
  });

  it("knows when answers can still be edited", () => {
    expect(canEditAnswers("choosing_target")).toBe(true);
    expect(canEditAnswers("ready")).toBe(true);
    expect(canEditAnswers("clarifying")).toBe(false);
    expect(canEditAnswers("generated")).toBe(false);
  });
});

describe("generation transitions", () => {
  it("a failed generation lands back on generated when a version already exists", () => {
    expect(
      transition("generating", "generation_failed", {
        ...ctx,
        hasVersions: true,
      }),
    ).toEqual({
      ok: true,
      status: "generated",
    });
  });

  it("refuses to start while another generation is running", () => {
    const result = transition("generating", "start_generating", ctx);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.message).toContain(
      "already being written",
    );
  });

  it("lets a stale generation be started again (the function was cut off)", () => {
    expect(
      transition("generating", "start_generating", {
        ...ctx,
        generationStale: true,
      }),
    ).toEqual({
      ok: true,
      status: "generating",
    });
  });

  it("cannot edit answers or change tool while generating or generated", () => {
    for (const from of ["generating", "generated"] as const) {
      expect(transition(from, "edit_answers", ctx).ok).toBe(false);
      expect(transition(from, "change_target", ctx).ok).toBe(false);
    }
  });
});
