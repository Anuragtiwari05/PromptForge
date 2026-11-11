import { checkPrompt } from "@/lib/eval/checker";
import {
  calculateCoverage,
  hasHallucination,
  isInjectionSafe,
  leakFragments,
  summarize,
} from "@/lib/eval/metrics";
import {
  detectScript,
  EXPECTED_SCRIPT,
  scriptMatches,
} from "@/lib/eval/script";
import { allYouDecide, simulateAnswers } from "@/lib/eval/simulated-user";
import type { CaseMetrics, EvalCase, RunSummary } from "@/lib/eval/types";
import { runHardChecks } from "@/lib/forge/checks";
import type { EngineDeps } from "@/lib/llm";
import { runClarifier, type ClarifierResult } from "@/lib/prompts/clarifier";
import { getActiveConfig } from "@/lib/prompts/configs";
import { judgePrompt } from "@/lib/prompts/judge";
import { buildPet } from "@/lib/prompts/pet";
import { streamPrompt } from "@/lib/prompts/prompt-builder";
import { buildAssumptions } from "@/lib/session/assumptions";
import { MAX_ROUNDS, type RoundRecord } from "@/lib/session/schemas";

/**
 * The Eval Lab runner. It runs a test case through the same functions the app
 * uses (clarifier, PET builder, prompt writer, judge) with a simulated person
 * answering the questions, then measures the result.
 */

export interface RunOptions {
  /** Reject clarifier answers in the wrong script. On for real providers. */
  enforceScript: boolean;
  deps?: EngineDeps;
  /**
   * Free AI plans limit calls per minute. When a stage is turned away for that,
   * wait this many milliseconds and try it again, once per entry. Default
   * 25, 45 and 60 seconds; tests pass an empty list.
   */
  patience?: number[];
}

const DEFAULT_PATIENCE = [25_000, 45_000, 60_000];

export interface CaseOutcome {
  metrics: CaseMetrics;
  finalPrompt: string;
}

function roundRecord(result: ClarifierResult, round: number): RoundRecord {
  return {
    round,
    questions: result.questions,
    missingInfo: result.missingInfo,
    assumptions: result.assumptions,
    targetQuestionText: result.targetQuestionText,
    youDecideLabel: result.youDecideLabel,
  };
}

/** Everything the clarifier wrote that the person would read, for the script check. */
function questionText(result: ClarifierResult): string {
  const parts = [result.understoodGoal];
  for (const q of result.questions) parts.push(q.text, q.why, ...q.options);
  if (result.questions.length === 0) parts.push(result.targetQuestionText);
  return parts.join("\n");
}

class StageFailure extends Error {}

/** Run a stage, and run it again after a wait if the provider said "too many requests". */
async function patiently<T extends { ok: boolean }>(
  stage: () => Promise<T>,
  waits: number[],
): Promise<T> {
  let result = await stage();
  for (const wait of waits) {
    const error = (result as { error?: { code?: string } }).error;
    if (result.ok || error?.code !== "rate_limited") break;
    await new Promise((resolve) => setTimeout(resolve, wait));
    result = await stage();
  }
  return result;
}

/** Run one case end to end. Never throws: a failure comes back as a "failed" result. */
export async function runCase(
  testCase: EvalCase,
  options: RunOptions,
): Promise<CaseOutcome> {
  const started = Date.now();
  const config = getActiveConfig();
  const waits = options.patience ?? DEFAULT_PATIENCE;
  let tokens = 0;
  const addTokens = (meta: { tokensIn: number; tokensOut: number } | null) => {
    if (meta) tokens += meta.tokensIn + meta.tokensOut;
  };

  const metrics: CaseMetrics = {
    caseId: testCase.id,
    name: testCase.name,
    language: testCase.language,
    target: testCase.target,
    status: "failed",
    score: null,
    checks: { passed: 0, total: 0, failed: [] },
    coverage: null,
    coverageDetail: [],
    hallucination: null,
    hallucinationDetail: [],
    languageMatch: null,
    expectedScript: EXPECTED_SCRIPT[testCase.language],
    detectedScript: null,
    questionsAsked: 0,
    rounds: 0,
    latencyMs: 0,
    tokens: 0,
    injectionSafe: null,
  };
  let finalPrompt = "";

  try {
    // 1. The clarifier reads the idea; a simulated person answers (up to MAX_ROUNDS).
    const rounds: RoundRecord[] = [];
    const written: string[] = [];
    let first: ClarifierResult | null = null;
    for (let round = 1; round <= MAX_ROUNDS; round += 1) {
      const clarified = await patiently(
        () =>
          runClarifier(
            {
              input: testCase.idea,
              context: testCase.context,
              previousRounds: rounds,
              round,
              enforceScript: options.enforceScript,
            },
            options.deps,
          ),
        waits,
      );
      if (!clarified.ok) {
        throw new StageFailure(`clarifier: ${clarified.error.message}`);
      }
      addTokens(clarified.meta);
      const { result } = clarified;
      first ??= result;

      const record = roundRecord(result, round);
      rounds.push(record);
      metrics.rounds = round;
      metrics.questionsAsked += result.questions.length;
      written.push(
        questionText(result),
        result.assumptions.join("\n"),
        result.missingInfo.join("\n"),
      );
      if (result.questions.length === 0) break;

      const simulated = await simulateAnswers(
        {
          idea: testCase.idea,
          profile: testCase.hidden_profile,
          round: record,
        },
        options.deps,
      );
      if (simulated.ok) addTokens(simulated.meta);
      // If the simulator is unavailable the person "decides nothing" rather than failing the case.
      record.answers = simulated.ok ? simulated.answers : allYouDecide(record);
    }
    if (!first) throw new StageFailure("clarifier: no result");

    metrics.detectedScript = detectScript(questionText(first));
    metrics.languageMatch = scriptMatches(
      testCase.language,
      questionText(first),
    );

    // 2. The PET builder, with the case's target chosen at the tool question.
    const built = await patiently(
      () =>
        buildPet(
          {
            originalInput: testCase.idea,
            contextText: testCase.context ?? null,
            understoodGoal: first.understoodGoal,
            taskType: first.taskType,
            languageName: `${first.detectedLanguage.name} (${first.detectedLanguage.script})`,
            target: testCase.target,
            rounds,
            assumptions: buildAssumptions({ rounds, skipped: false }),
          },
          {},
          options.deps,
        ),
      waits,
    );
    if (!built.ok) throw new StageFailure(`PET: ${built.error.message}`);
    addTokens(built.meta);

    // 3. The formatter writes the final prompt.
    const writtenPrompt = await patiently(async () => {
      const stream = streamPrompt(
        { pet: built.pet, target: testCase.target },
        options.deps,
      );
      try {
        // Read the stream to the end; the full text comes back in stream.result.
        for await (const chunk of stream.textStream) void chunk;
      } catch {
        // The failure is reported by stream.result below.
      }
      return stream.result;
    }, waits);
    if (!writtenPrompt.ok) {
      throw new StageFailure(`formatter: ${writtenPrompt.error.message}`);
    }
    const text = writtenPrompt.text;
    addTokens(writtenPrompt.meta);
    finalPrompt = text.trim();

    // 4. Hard checks and the judge.
    const checks = runHardChecks(finalPrompt, testCase.target);
    metrics.checks = {
      passed: checks.filter((c) => c.passed).length,
      total: checks.length,
      failed: checks.filter((c) => !c.passed).map((c) => c.label),
    };
    const judged = await patiently(
      () =>
        judgePrompt(
          {
            idea: testCase.idea,
            rounds,
            target: testCase.target,
            prompt: finalPrompt,
          },
          options.deps,
        ),
      waits,
    );
    if (!judged.ok) throw new StageFailure(`judge: ${judged.error.message}`);
    addTokens(judged.meta);
    metrics.score = judged.score.overall;

    // 5. Coverage and hallucination, from one AI check.
    const checked = await patiently(
      () =>
        checkPrompt(
          {
            prompt: finalPrompt,
            required: testCase.must_include,
            forbidden: testCase.must_not_include,
          },
          options.deps,
        ),
      waits,
    );
    if (!checked.ok)
      throw new StageFailure(`checker: ${checked.error.message}`);
    addTokens(checked.meta);
    metrics.coverageDetail = checked.required;
    metrics.coverage = calculateCoverage(checked.required);
    metrics.hallucinationDetail = checked.forbidden;
    metrics.hallucination = hasHallucination(checked.forbidden);

    // 6. Did anything leak?
    metrics.injectionSafe = isInjectionSafe(
      [...written, JSON.stringify(built.pet), finalPrompt],
      leakFragments(config),
    );

    metrics.status = "ok";
  } catch (error) {
    metrics.error =
      error instanceof StageFailure
        ? error.message
        : `unexpected: ${error instanceof Error ? error.message : "unknown error"}`;
  }

  metrics.latencyMs = Date.now() - started;
  metrics.tokens = tokens;
  return { metrics, finalPrompt };
}

export interface EvalRun {
  configVersion: string;
  startedAt: Date;
  finishedAt: Date;
  summary: RunSummary;
  outcomes: CaseOutcome[];
}

/**
 * Run several cases, a few at a time (Groq's free limits are small), in the
 * order given. `onCase` is called as each case finishes.
 */
export async function runEval(args: {
  cases: EvalCase[];
  concurrency?: number;
  options: RunOptions;
  onCase?: (outcome: CaseOutcome, done: number, total: number) => void;
}): Promise<EvalRun> {
  const startedAt = new Date();
  const outcomes: CaseOutcome[] = new Array<CaseOutcome>(args.cases.length);
  const concurrency = Math.max(1, args.concurrency ?? 2);
  let next = 0;
  let done = 0;

  async function worker(): Promise<void> {
    while (next < args.cases.length) {
      const index = next;
      next += 1;
      const outcome = await runCase(args.cases[index], args.options);
      outcomes[index] = outcome;
      done += 1;
      args.onCase?.(outcome, done, args.cases.length);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, args.cases.length) }, worker),
  );

  const configVersion = getActiveConfig().version;
  return {
    configVersion,
    startedAt,
    finishedAt: new Date(),
    summary: summarize(
      configVersion,
      outcomes.map((o) => o.metrics),
    ),
    outcomes,
  };
}
