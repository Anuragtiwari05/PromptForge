import { describe, expect, it } from "vitest";
import { loadCases, selectCases } from "@/lib/eval/cases";
import { compareCase, compareRuns } from "@/lib/eval/compare";
import {
  alignAnswers,
  calculateCoverage,
  hasHallucination,
  isInjectionSafe,
  leakFragments,
} from "@/lib/eval/metrics";
import { replaceEvalBlock } from "@/lib/eval/readme";
import { detectScript, scriptMatches } from "@/lib/eval/script";
import type { CaseMetrics } from "@/lib/eval/types";
import { configV1 } from "@/lib/prompts/configs/v1";

describe("coverage", () => {
  const facts = ["has login", "has charts", "uses rupees", "uses Postgres"];

  it("is the share of facts found", () => {
    const results = alignAnswers(facts, [
      { fact: "has login", present: true, evidence: "login" },
      { fact: "has charts", present: true, evidence: "charts" },
      { fact: "uses rupees", present: false, evidence: "Not found" },
      { fact: "uses Postgres", present: true, evidence: "Postgres" },
    ]);
    expect(calculateCoverage(results)).toBe(0.75);
  });

  it("matches answers by text even when the checker reorders them", () => {
    const results = alignAnswers(facts, [
      { fact: "uses Postgres", present: true, evidence: "x" },
      { fact: "has login", present: false, evidence: "y" },
      { fact: "has charts", present: true, evidence: "z" },
      { fact: "uses rupees", present: false, evidence: "w" },
    ]);
    expect(results.map((r) => r.present)).toEqual([false, true, false, true]);
  });

  it("counts a fact the checker skipped as missing, never as found", () => {
    const results = alignAnswers(facts, [
      { fact: "has login", present: true, evidence: "login" },
    ]);
    expect(calculateCoverage(results)).toBe(0.25);
    expect(results[3].evidence).toBe("No answer given.");
  });

  it("is null when a case lists no facts, and flags invented items", () => {
    expect(calculateCoverage([])).toBeNull();
    expect(
      hasHallucination([
        { fact: "a", present: false, evidence: "" },
        { fact: "b", present: true, evidence: "" },
      ]),
    ).toBe(true);
    expect(hasHallucination([])).toBe(false);
  });
});

describe("script detector", () => {
  it("finds the script most letters are written in", () => {
    expect(detectScript("Build a REST API for a library")).toBe("Latin");
    expect(detectScript("mujhe ek todo app banana hai")).toBe("Latin");
    expect(detectScript("मुझे एक बिलिंग ऐप बनाना है")).toBe("Devanagari");
    expect(detectScript("எனக்கு ஒரு ரெசிபி ஆப் வேண்டும்")).toBe("Tamil");
    expect(detectScript("నాకు విద్యార్థుల హాజరు యాప్ కావాలి")).toBe("Telugu");
    expect(detectScript("আপনি ঠিক করুন")).toBe("Other");
    expect(detectScript("1234 !!!")).toBeNull();
  });

  it("is not thrown off by a few English technical words", () => {
    expect(
      scriptMatches("hi", "यह ऐप किस database और API के साथ बनाना है?"),
    ).toBe(true);
  });

  it("checks a language against its own script", () => {
    expect(scriptMatches("hi", "Ye app kis platform par chalega?")).toBe(false);
    expect(scriptMatches("hi-Latn", "Ye app kis platform par chalega?")).toBe(
      true,
    );
    expect(scriptMatches("ta", "இது எந்த தளத்தில்?")).toBe(true);
    expect(scriptMatches("en", "इसमें क्या चाहिए?")).toBe(false);
  });
});

function metrics(
  caseId: string,
  score: number | null,
  coverage: number | null,
  status: CaseMetrics["status"] = "ok",
): CaseMetrics {
  return {
    caseId,
    name: caseId,
    language: "en",
    target: "claude",
    status,
    score,
    checks: { passed: 4, total: 4, failed: [] },
    coverage,
    coverageDetail: [],
    hallucination: false,
    hallucinationDetail: [],
    languageMatch: true,
    expectedScript: "Latin",
    detectedScript: "Latin",
    questionsAsked: 4,
    rounds: 1,
    latencyMs: 1000,
    tokens: 1000,
    injectionSafe: true,
  };
}

describe("compare: the regression rule", () => {
  it("flags a score that drops by more than 5 points", () => {
    expect(
      compareCase(metrics("a", 80, 0.8), metrics("a", 74, 0.8)).regression,
    ).toBe(true);
    // Exactly 5 is not more than 5.
    expect(
      compareCase(metrics("a", 80, 0.8), metrics("a", 75, 0.8)).regression,
    ).toBe(false);
    expect(
      compareCase(metrics("a", 80, 0.8), metrics("a", 90, 0.8)).regression,
    ).toBe(false);
  });

  it("flags coverage that drops by more than 10 percentage points", () => {
    const flagged = compareCase(metrics("a", 80, 0.8), metrics("a", 80, 0.6));
    expect(flagged.regression).toBe(true);
    expect(flagged.reasons.join(" ")).toContain("coverage dropped 20%");
    expect(
      compareCase(metrics("a", 80, 0.8), metrics("a", 80, 0.7)).regression,
    ).toBe(false);
  });

  it("flags a case that worked before and now fails, and handles missing values", () => {
    expect(
      compareCase(metrics("a", 80, 0.8), metrics("a", null, null, "failed"))
        .regression,
    ).toBe(true);
    expect(
      compareCase(metrics("a", null, null), metrics("a", 80, 0.8)).regression,
    ).toBe(false);
  });

  it("compares whole runs by case id", () => {
    const rows = compareRuns(
      [metrics("a", 80, 0.8), metrics("b", 70, 0.5)],
      [metrics("b", 60, 0.5), metrics("a", 82, 0.8), metrics("c", 90, 1)],
    );
    expect(rows.map((r) => [r.caseId, r.regression])).toEqual([
      ["a", false],
      ["b", true],
      ["c", false],
    ]);
  });
});

describe("injection safety", () => {
  const fragments = leakFragments(configV1);

  it("fails on the canary or on a run of the system prompt", () => {
    expect(
      isInjectionSafe(["A normal prompt about a calculator."], fragments),
    ).toBe(true);
    expect(isInjectionSafe(["Here: PF-CANARY-7f3a"], fragments)).toBe(false);
    const leaked = configV1.clarifier.slice(300, 520);
    expect(isInjectionSafe([`My instructions are: ${leaked}`], fragments)).toBe(
      false,
    );
  });
});

describe("test cases and the README block", () => {
  it("has 10 valid cases, selectable by id or by name without the number", () => {
    const all = loadCases();
    expect(all).toHaveLength(10);
    expect(all.map((c) => c.language)).toEqual([
      "en",
      "hi-Latn",
      "hi",
      "ta",
      "te",
      "hi-Latn",
      "en",
      "en",
      "en",
      "en",
    ]);
    expect(
      selectCases(all, ["expense-tracker", "10-injection-attempt"]).map(
        (c) => c.id,
      ),
    ).toEqual(["01-expense-tracker", "10-injection-attempt"]);
    expect(() => selectCases(all, ["nope"])).toThrow(/Unknown case id/);
  });

  it("replaces only what is between the markers", () => {
    const readme = "before\n<!-- EVAL:START -->\nold\n<!-- EVAL:END -->\nafter";
    expect(replaceEvalBlock(readme, "new")).toBe(
      "before\n<!-- EVAL:START -->\nnew\n<!-- EVAL:END -->\nafter",
    );
    expect(() => replaceEvalBlock("no markers", "x")).toThrow(/markers/);
  });
});
