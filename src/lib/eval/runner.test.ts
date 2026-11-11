import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "@/db/client";
import { resetServerEnvCache } from "@/env";
import { loadCases, selectCases } from "@/lib/eval/cases";
import { runEval } from "@/lib/eval/runner";
import { loadQualityReport } from "@/lib/eval/report";
import { findRun, latestReportRun, saveRun } from "@/lib/eval/store";

/**
 * Integration test for the Eval Lab: mock mode, two real test cases through
 * the whole pipeline, saved to an in-process Postgres and read back.
 */

const ENV_KEYS = ["LLM_MOCK", "DATABASE_URL"] as const;
const saved: Record<string, string | undefined> = {};

beforeAll(async () => {
  for (const key of ENV_KEYS) saved[key] = process.env[key];
  Object.assign(process.env, { LLM_MOCK: "1", DATABASE_URL: "" });
  resetServerEnvCache();
  resetDbForTests();
  await getDb();
}, 60_000);

afterAll(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  resetServerEnvCache();
  resetDbForTests();
});

vi.setConfig({ testTimeout: 60_000 });

const quiet = { log: () => undefined };

describe("eval runner (mock mode)", () => {
  it("runs two cases, measures them and saves the run", async () => {
    const cases = selectCases(loadCases(), [
      "expense-tracker",
      "todo-hinglish",
    ]);
    const finished: string[] = [];

    const run = await runEval({
      cases,
      concurrency: 2,
      options: { enforceScript: false, deps: quiet, patience: [] },
      onCase: (outcome) => finished.push(outcome.metrics.caseId),
    });

    expect(finished.sort()).toEqual(["01-expense-tracker", "02-todo-hinglish"]);
    // Results come back in the order the cases were given.
    expect(run.outcomes.map((o) => o.metrics.caseId)).toEqual([
      "01-expense-tracker",
      "02-todo-hinglish",
    ]);

    const [expense] = run.outcomes;
    expect(expense.metrics).toMatchObject({
      status: "ok",
      target: "claude",
      expectedScript: "Latin",
      languageMatch: true,
      injectionSafe: true,
      hallucination: false,
    });
    expect(expense.metrics.score).toBeGreaterThan(0);
    // The mock checker finds 4 of the 5 required facts.
    expect(expense.metrics.coverage).toBe(0.8);
    expect(expense.metrics.questionsAsked).toBeGreaterThan(0);
    expect(expense.metrics.tokens).toBeGreaterThan(0);
    expect(expense.finalPrompt).toContain("<persona>");

    expect(run.summary).toMatchObject({
      configVersion: "v1",
      cases: 2,
      completed: 2,
      avgCoverage: 0.8,
      languageMatchRate: 1,
      injectionSafeRate: 1,
    });

    // Save it and read it back.
    const db = await getDb();
    const id = await saveRun(db, {
      ...run,
      summary: { ...run.summary, partial: false },
    });
    const stored = await findRun(db, id.slice(0, 8));
    expect(stored?.results).toHaveLength(2);
    expect(stored?.results[0].finalPrompt).toContain("<persona>");
    expect(stored?.summary?.avgCoverage).toBe(0.8);
    expect((await findRun(db, "latest"))?.id).toBe(id);
    expect((await latestReportRun(db))?.id).toBe(id);

    // The public report reads the same run: real numbers only.
    const report = await loadQualityReport();
    expect(report).toMatchObject({
      configVersion: "v1",
      summary: { cases: 2, avgCoverage: 0.8 },
    });
    expect(report?.cases.map((c) => c.name)).toEqual([
      "Expense tracker",
      "To-do app (Hinglish)",
    ]);
  });

  it("keeps a partial run out of the public report", async () => {
    const db = await getDb();
    const before = await latestReportRun(db);
    const run = await runEval({
      cases: selectCases(loadCases(), ["expense-tracker"]),
      options: { enforceScript: false, deps: quiet, patience: [] },
    });
    await saveRun(db, { ...run, summary: { ...run.summary, partial: true } });

    expect((await findRun(db, "latest"))?.summary?.partial).toBe(true);
    expect((await latestReportRun(db))?.id).toBe(before?.id);
  });
});
