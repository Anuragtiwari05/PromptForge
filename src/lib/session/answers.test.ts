import { describe, expect, it } from "vitest";
import { lastQuestionRound, normalizeAnswers } from "@/lib/session/answers";
import { buildAssumptions } from "@/lib/session/assumptions";
import type { RoundRecord } from "@/lib/session/schemas";

const round: RoundRecord = {
  round: 1,
  questions: [
    {
      id: "r1q1",
      topic: "platform",
      text: "Where will it run?",
      why: "w",
      type: "single_choice",
      options: ["Web", "Mobile", "You decide"],
      allow_skip: true,
    },
    {
      id: "r1q2",
      topic: "features",
      text: "Which features?",
      why: "w",
      type: "multi_choice",
      options: ["Search", "Export", "You decide"],
      allow_skip: true,
    },
    {
      id: "r1q3",
      topic: "constraints",
      text: "Any limits?",
      why: "w",
      type: "free_text",
      options: [],
      allow_skip: true,
    },
  ],
  missingInfo: ["Hosting"],
  assumptions: ["It is a web app"],
  targetQuestionText: "Which AI tool will you use to build this?",
  youDecideLabel: "You decide",
};

describe("normalizeAnswers", () => {
  it("stores choices and free text in the stored shape", () => {
    const result = normalizeAnswers(round, [
      { questionId: "r1q1", value: "Web" },
      { questionId: "r1q2", value: ["Search", "Export"] },
      { questionId: "r1q3", value: "  no logins  " },
    ]);
    expect(result).toEqual({
      ok: true,
      answers: [
        { questionId: "r1q1", values: ["Web"], youDecide: false },
        { questionId: "r1q2", values: ["Search", "Export"], youDecide: false },
        { questionId: "r1q3", values: ["no logins"], youDecide: false },
      ],
    });
  });

  it("marks the You decide option and drops other picks with it", () => {
    const result = normalizeAnswers(round, [
      { questionId: "r1q1", value: "You decide" },
      { questionId: "r1q2", value: ["Search", "You decide"] },
    ]);
    expect(result).toEqual({
      ok: true,
      answers: [
        { questionId: "r1q1", values: [], youDecide: true },
        { questionId: "r1q2", values: [], youDecide: true },
      ],
    });
  });

  it("leaves blank and empty answers out, so they count as unanswered", () => {
    const result = normalizeAnswers(round, [
      { questionId: "r1q1", value: "" },
      { questionId: "r1q2", value: [] },
      { questionId: "r1q3", value: "   " },
    ]);
    expect(result).toEqual({ ok: true, answers: [] });
  });

  it.each([
    ["a question that was not asked", [{ questionId: "nope", value: "x" }]],
    [
      "the same question twice",
      [
        { questionId: "r1q1", value: "Web" },
        { questionId: "r1q1", value: "Mobile" },
      ],
    ],
    [
      "an option that was not offered",
      [{ questionId: "r1q1", value: "Desktop" }],
    ],
    [
      "two picks for a single choice",
      [{ questionId: "r1q1", value: ["Web", "Mobile"] }],
    ],
    [
      "an over-long free text answer",
      [{ questionId: "r1q3", value: "x".repeat(1001) }],
    ],
  ])("rejects %s", (_name, answers) => {
    const result = normalizeAnswers(round, answers);
    expect(result.ok).toBe(false);
  });
});

describe("lastQuestionRound", () => {
  it("skips rounds that asked nothing", () => {
    const empty: RoundRecord = { ...round, round: 2, questions: [] };
    expect(lastQuestionRound([round, empty])).toBe(round);
    expect(lastQuestionRound([empty])).toBeNull();
    expect(lastQuestionRound([])).toBeNull();
  });
});

describe("buildAssumptions", () => {
  it("adds every unanswered or left-to-you question to the model's assumptions", () => {
    const answered: RoundRecord = {
      ...round,
      answers: [
        { questionId: "r1q1", values: ["Web"], youDecide: false },
        { questionId: "r1q2", values: [], youDecide: true },
      ],
    };
    expect(buildAssumptions({ rounds: [answered], skipped: false })).toEqual([
      "It is a web app",
      "Which features? You decide",
      "Any limits? You decide",
    ]);
  });

  it("uses what the model listed as missing when the visitor skips", () => {
    expect(buildAssumptions({ rounds: [round], skipped: true })).toEqual([
      "It is a web app",
      "Hosting",
    ]);
  });

  it("is rebuilt from the rounds, so editing answers leaves nothing stale", () => {
    const first = buildAssumptions({
      rounds: [{ ...round, answers: [] }],
      skipped: false,
    });
    const edited = buildAssumptions({
      rounds: [
        {
          ...round,
          answers: [
            { questionId: "r1q1", values: ["Web"], youDecide: false },
            { questionId: "r1q2", values: ["Search"], youDecide: false },
            { questionId: "r1q3", values: ["none"], youDecide: false },
          ],
        },
      ],
      skipped: false,
    });
    expect(first).toHaveLength(4);
    expect(edited).toEqual(["It is a web app"]);
  });

  it("removes duplicates and blanks", () => {
    const duplicated: RoundRecord = {
      ...round,
      assumptions: ["Same thing", "same thing", "  ", "Other"],
      questions: [],
    };
    expect(buildAssumptions({ rounds: [duplicated], skipped: false })).toEqual([
      "Same thing",
      "Other",
    ]);
  });

  it("works with no rounds at all", () => {
    expect(buildAssumptions({ rounds: [], skipped: true })).toEqual([]);
  });
});
