import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  countWords,
  findPlaceholder,
  missingStructure,
  runHardChecks,
  WORD_RANGE,
} from "@/lib/forge/checks";
import { buildScore, computeOverall } from "@/lib/forge/score";
import {
  CRITERIA,
  TARGETS,
  type CriterionKey,
  type Target,
} from "@/lib/forge/schemas";
import { CANARY } from "@/lib/prompts/clarifier";

// ---------------------------------------------------------------------------
// Overall score
// ---------------------------------------------------------------------------

const all = (score: number) =>
  Object.fromEntries(
    CRITERIA.map((c) => [c.key, { score, evidence: "e" }]),
  ) as Record<CriterionKey, { score: number; evidence: string }>;

describe("overall score", () => {
  it("uses the weights: goal 15, context 15, requirements 20, constraints 10, acceptance 15, edge cases 10, structure 5, faithfulness 10", () => {
    expect(Object.fromEntries(CRITERIA.map((c) => [c.key, c.weight]))).toEqual({
      goal_clarity: 15,
      context_sufficiency: 15,
      requirements_completeness: 20,
      constraints_scope: 10,
      acceptance_criteria: 15,
      edge_cases: 10,
      structure_fit: 5,
      faithfulness: 10,
    });
    expect(CRITERIA.reduce((sum, c) => sum + c.weight, 0)).toBe(100);
  });

  it("is 100 when everything is 10 and 0 when everything is 0", () => {
    expect(computeOverall(all(10))).toBe(100);
    expect(computeOverall(all(0))).toBe(0);
    expect(computeOverall(all(5))).toBe(50);
  });

  it("weights each criterion by its share, not equally", () => {
    // Only requirements (weight 20) scores 10: 20 points. Only structure (5): 5 points.
    expect(
      computeOverall({ ...all(0), requirements_completeness: { score: 10 } }),
    ).toBe(20);
    expect(computeOverall({ ...all(0), structure_fit: { score: 10 } })).toBe(5);
  });

  it("matches a worked example", () => {
    const scores = {
      goal_clarity: 8,
      context_sufficiency: 7,
      requirements_completeness: 6,
      constraints_scope: 7,
      acceptance_criteria: 5,
      edge_cases: 4,
      structure_fit: 9,
      faithfulness: 9,
    };
    const criteria = Object.fromEntries(
      Object.entries(scores).map(([k, score]) => [k, { score, evidence: "e" }]),
    ) as Record<CriterionKey, { score: number; evidence: string }>;
    // 12 + 10.5 + 12 + 7 + 7.5 + 4 + 4.5 + 9 = 66.5, rounded to 67
    expect(computeOverall(criteria)).toBe(67);
  });

  it("clamps scores outside 0 to 10", () => {
    expect(computeOverall(all(99))).toBe(100);
    expect(computeOverall(all(-4))).toBe(0);
  });

  it("builds the stored score with labels, rounds scores and keeps at most 3 suggestions", () => {
    const score = buildScore(
      { ...all(7.6) },
      [1, 2, 3, 4, 5].map((n) => ({
        title: ` T${n} `,
        instruction: ` Do ${n} `,
      })),
    );
    expect(score.criteria).toHaveLength(8);
    expect(score.criteria[0]).toMatchObject({
      key: "goal_clarity",
      label: "Goal clarity",
      weight: 15,
      score: 8,
    });
    expect(score.suggestions).toEqual([
      { title: "T1", instruction: "Do 1" },
      { title: "T2", instruction: "Do 2" },
      { title: "T3", instruction: "Do 3" },
    ]);
    expect(score.overall).toBe(computeOverall(all(7.6)));
  });
});

// ---------------------------------------------------------------------------
// Hard checks
// ---------------------------------------------------------------------------

const fixture = JSON.parse(
  readFileSync(
    path.join(process.cwd(), "fixtures", "llm", "generate.json"),
    "utf8",
  ),
) as { textCases: Array<{ name: string; when: string[]; text: string }> };

const promptFor = (target: Target): string => {
  const found = fixture.textCases.find(
    (c) => c.name === `prompt for ${target}`,
  );
  if (!found) throw new Error(`no fixture prompt for ${target}`);
  return found.text;
};

const words = (n: number) =>
  Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

describe("hard check: length", () => {
  it("counts words", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("  one   two\nthree ")).toBe(3);
  });

  it.each(TARGETS.filter((t) => t !== "github_copilot"))(
    "%s: 250 to 900 words",
    (target) => {
      const status = (text: string) =>
        runHardChecks(text, target).find((c) => c.id === "words")!;
      expect(status(words(249)).passed).toBe(false);
      expect(status(words(250)).passed).toBe(true);
      expect(status(words(900)).passed).toBe(true);
      expect(status(words(901)).passed).toBe(false);
      expect(status(words(901)).detail).toBe("901 words, expected 250 to 900");
    },
  );

  it("github_copilot: under 200 words", () => {
    expect(WORD_RANGE.github_copilot.max).toBe(200);
    const status = (n: number) =>
      runHardChecks(words(n), "github_copilot").find((c) => c.id === "words")!
        .passed;
    expect(status(200)).toBe(true);
    expect(status(201)).toBe(false);
    expect(status(10)).toBe(false);
  });
});

describe("hard check: placeholders", () => {
  it.each([
    "Use [insert your stack here] for the server.",
    "Hello {{name}}, welcome.",
    "Call <insert endpoint> next.",
    "Add the rest later, TBD.",
    "Remember to TODO the tests.",
    "Set the key to XXXX before running.",
    "Use [your name] as the author.",
  ])("finds a placeholder in: %s", (text) => {
    expect(findPlaceholder(text)).not.toBeNull();
  });

  it.each([
    "Use Node.js with TypeScript and PostgreSQL.",
    "Call the endpoint /api/items?limit=10 and read items[0].",
    "<persona>You are an engineer.</persona>",
    "- [ ] Tests pass",
  ])("accepts clean text: %s", (text) => {
    expect(findPlaceholder(text)).toBeNull();
  });
});

describe("hard check: canary", () => {
  it("fails when the secret marker leaked", () => {
    const check = runHardChecks(
      `${promptFor("generic")}\n${CANARY}`,
      "generic",
    ).find((c) => c.id === "canary")!;
    expect(check.passed).toBe(false);
    expect(check.detail).not.toContain(CANARY);
  });

  it("passes when it did not", () => {
    expect(
      runHardChecks(promptFor("generic"), "generic").find(
        (c) => c.id === "canary",
      )!.passed,
    ).toBe(true);
  });
});

describe("hard check: structure for each of the 6 targets", () => {
  it.each(TARGETS)(
    "%s: the fixture prompt has everything required",
    (target) => {
      expect(missingStructure(promptFor(target), target)).toEqual([]);
      expect(
        runHardChecks(promptFor(target), target).every((c) => c.passed),
      ).toBe(true);
    },
  );

  it("claude: needs every XML section, opened and closed", () => {
    const text = promptFor("claude");
    expect(
      missingStructure(text.replace("</constraints>", ""), "claude"),
    ).toEqual(["<constraints> section"]);
    expect(
      missingStructure(
        text.replace(/<output_format>[\s\S]*<\/output_format>/, ""),
        "claude",
      ),
    ).toEqual(["<output_format> section"]);
    expect(missingStructure("Just some prose.", "claude")).toHaveLength(7);
  });

  it("chatgpt: needs all eight headings and numbered steps", () => {
    const text = promptFor("chatgpt");
    expect(
      missingStructure(
        text.replace("## Acceptance criteria", "Acceptance criteria"),
        "chatgpt",
      ),
    ).toEqual(['"Acceptance criteria" heading']);
    expect(missingStructure(text.replace(/^\d\. /gm, "- "), "chatgpt")).toEqual(
      ["numbered steps"],
    );
    expect(missingStructure("plain", "chatgpt")).toHaveLength(9);
  });

  it("claude_code: needs the agentic habits and a checklist", () => {
    const text = promptFor("claude_code");
    expect(
      missingStructure(
        text.replace(/Inspect the repo first\./, "Begin."),
        "claude_code",
      ),
    ).toContain("inspect the repo first");
    expect(
      missingStructure(text.replace(/- \[ \]/g, "-"), "claude_code"),
    ).toEqual(["acceptance checklist"]);
    expect(
      missingStructure(
        text.replace(/Ask me before any destructive action[^.]*\./, ""),
        "claude_code",
      ),
    ).toContain("ask before destructive actions");
    expect(
      missingStructure(text.replace(/commit(ted)?/gi, "save"), "claude_code"),
    ).toEqual(["commit often"]);
    expect(missingStructure("Build it.", "claude_code")).toHaveLength(7);
  });

  it("cursor: needs rules, steps, existing patterns and only needed files", () => {
    const text = promptFor("cursor");
    expect(
      missingStructure(text.replace("## Rules", "## Notes"), "cursor"),
    ).toEqual([]); // "rules" still appears in prose
    expect(missingStructure(text.replace(/^\d+\. /gm, "- "), "cursor")).toEqual(
      ["step-by-step tasks"],
    );
    expect(
      missingStructure(
        text.replace(/Follow the existing patterns and conventions/, "Be tidy"),
        "cursor",
      ),
    ).toEqual(["follow existing patterns"]);
    expect(missingStructure("Do it.", "cursor")).toHaveLength(4);
  });

  it("github_copilot: one focused task, not a document", () => {
    expect(
      missingStructure("# A\n## B\n### C\n#### D\nWrite it.", "github_copilot"),
    ).toEqual(["one focused task (too many sections)"]);
    expect(missingStructure("Write one function.", "github_copilot")).toEqual(
      [],
    );
  });

  it("generic: needs Persona, Environment and Task headings", () => {
    expect(missingStructure("## Persona\n## Task", "generic")).toEqual([
      '"Environment" heading',
    ]);
    expect(missingStructure("nothing", "generic")).toHaveLength(3);
  });

  it("the deliberately bad fixture fails length, placeholders and structure", () => {
    const bad = fixture.textCases.find((c) =>
      c.when.includes("fails-hard-check"),
    )!.text;
    const failed = runHardChecks(bad, "claude")
      .filter((c) => !c.passed)
      .map((c) => c.id);
    expect(failed).toEqual(["words", "placeholders", "structure"]);
  });
});
