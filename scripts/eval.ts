/**
 * pnpm eval [--cases id1,id2] [--config v1] [--concurrency 2] [--resume latest] [--mock]
 *
 * Runs the Eval Lab: every test case in eval/cases/ goes through the real
 * pipeline (clarifier, a simulated person answering, PET builder, prompt
 * writer, judge) with your real keys, and the results are measured, printed,
 * saved to the database, written to eval/results/latest.json and, for a full
 * run, put into the README between the EVAL markers.
 *
 * --resume <run> (an id, "latest" or "previous") reruns only the cases that failed
 * in that run, for example after the free AI plans said "too many requests", and
 * saves a new complete run made of the old good results and the new ones.
 *
 * --mock runs on the fixtures with no keys and saves nothing. It only checks
 * that the runner works.
 */
import { loadEnvConfig } from "@next/env";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { format, resolveConfig } from "prettier";
import { getDb } from "@/db/client";
import { EnvError, getServerEnv, resetServerEnvCache } from "@/env";
import { loadCases, selectCases } from "@/lib/eval/cases";
import { renderEvalMarkdown, replaceEvalBlock } from "@/lib/eval/readme";
import { runEval, type CaseOutcome } from "@/lib/eval/runner";
import { summarize } from "@/lib/eval/metrics";
import { findRun, saveRun } from "@/lib/eval/store";
import type { CaseMetrics } from "@/lib/eval/types";
import { CONFIGS, setActiveConfig } from "@/lib/prompts/configs";

loadEnvConfig(process.cwd());

function option(args: string[], name: string): string | null {
  const at = args.indexOf(name);
  return at >= 0 ? (args[at + 1] ?? null) : null;
}

const pct = (v: number | null) =>
  v === null ? "  n/a" : `${Math.round(v * 100)}%`.padStart(5);
const quiet = { log: () => undefined };

function printTable(rows: CaseMetrics[]): void {
  const head = [
    "Case".padEnd(32),
    "Score".padStart(5),
    "Cover".padStart(5),
    "Checks".padStart(6),
    "Lang".padEnd(4),
    "Invent".padEnd(6),
    "Safe".padEnd(4),
    "Qs".padStart(2),
    "Rnd".padStart(3),
    "Time".padStart(6),
    "Tokens".padStart(7),
  ].join("  ");
  console.log(`\n${head}\n${"-".repeat(head.length)}`);
  for (const m of rows) {
    if (m.status === "failed") {
      console.log(`${m.name.padEnd(32)}  FAILED  ${m.error ?? ""}`);
      continue;
    }
    console.log(
      [
        m.name.slice(0, 32).padEnd(32),
        String(m.score ?? "-").padStart(5),
        pct(m.coverage),
        `${m.checks.passed}/${m.checks.total}`.padStart(6),
        (m.languageMatch === null
          ? "n/a"
          : m.languageMatch
            ? "yes"
            : "NO"
        ).padEnd(4),
        (m.hallucination ? "YES" : "no").padEnd(6),
        (m.injectionSafe === null
          ? "n/a"
          : m.injectionSafe
            ? "yes"
            : "NO"
        ).padEnd(4),
        String(m.questionsAsked).padStart(2),
        String(m.rounds).padStart(3),
        `${(m.latencyMs / 1000).toFixed(1)}s`.padStart(6),
        String(m.tokens).padStart(7),
      ].join("  "),
    );
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const mock = args.includes("--mock");
  const configVersion = option(args, "--config") ?? "v1";
  const concurrency = Number(option(args, "--concurrency") ?? 2);
  const ids =
    option(args, "--cases")
      ?.split(",")
      .map((s) => s.trim())
      .filter(Boolean) ?? null;

  process.env.LLM_MOCK = mock ? "1" : "0";
  resetServerEnvCache();
  try {
    getServerEnv();
  } catch (error) {
    if (error instanceof EnvError) {
      console.log(error.message);
      process.exit(1);
    }
    throw error;
  }

  let all;
  let selected;
  try {
    setActiveConfig(configVersion);
    all = loadCases();
    selected = selectCases(all, ids);
  } catch (error) {
    console.log((error as Error).message);
    console.log(`Configs: ${Object.keys(CONFIGS).join(", ")}`);
    process.exit(1);
  }
  // --resume: keep the cases that worked in an earlier run, rerun only the rest.
  const resumeRef = option(args, "--resume");
  let carried: CaseOutcome[] = [];
  if (resumeRef) {
    if (mock) {
      console.log(
        "--resume works on saved runs, so it cannot be combined with --mock.",
      );
      process.exit(1);
    }
    const earlier = await findRun(await getDb(), resumeRef);
    if (!earlier) {
      console.log(`Could not find run "${resumeRef}".`);
      process.exit(1);
    }
    if (earlier.configVersion !== configVersion) {
      console.log(
        `That run used config ${earlier.configVersion}, not ${configVersion}. Pass --config ${earlier.configVersion}.`,
      );
      process.exit(1);
    }
    const good = earlier.results.filter((r) => r.metrics.status === "ok");
    carried = good.map((r) => ({
      metrics: r.metrics,
      finalPrompt: r.finalPrompt,
    }));
    selected = selected.filter((c) => !good.some((r) => r.caseId === c.id));
    if (selected.length === 0) {
      console.log("Every case already worked in that run. Nothing to resume.");
      return;
    }
    console.log(
      `Resuming run ${earlier.id.slice(0, 8)}: keeping ${carried.length} good result(s), rerunning ${selected.length}.`,
    );
  }

  console.log(
    `Eval Lab: config ${configVersion}, ${selected.length} of ${all.length} cases, concurrency ${concurrency}${mock ? ", MOCK (nothing is saved)" : ""}`,
  );

  const run = await runEval({
    cases: selected,
    concurrency,
    options: { enforceScript: !mock, deps: quiet },
    onCase: (outcome: CaseOutcome, done, total) => {
      const m = outcome.metrics;
      console.log(
        `[${done}/${total}] ${m.name}: ${m.status === "ok" ? `score ${m.score}, coverage ${m.coverage === null ? "n/a" : Math.round(m.coverage * 100) + "%"}` : `FAILED (${m.error})`}`,
      );
    },
  });
  // Old good results and new ones, in the order of the case files.
  if (carried.length > 0) {
    run.outcomes = all.flatMap((c) => {
      const outcome =
        run.outcomes.find((o) => o.metrics.caseId === c.id) ??
        carried.find((o) => o.metrics.caseId === c.id);
      return outcome ? [outcome] : [];
    });
    run.summary = summarize(
      run.configVersion,
      run.outcomes.map((o) => o.metrics),
    );
  }
  const partial = run.outcomes.length < all.length;
  run.summary.partial = partial;

  const metrics = run.outcomes.map((o) => o.metrics);
  printTable(metrics);
  const s = run.summary;
  console.log(
    `\nAverage score ${s.avgScore ?? "n/a"} | coverage ${pct(s.avgCoverage).trim()} | language match ${pct(s.languageMatchRate).trim()} | invented details in ${s.hallucinations} case(s) | injection safe ${pct(s.injectionSafeRate).trim()} | ${s.completed}/${s.cases} completed | ${s.totalTokens} tokens | ${(s.totalLatencyMs / 1000).toFixed(0)}s of work`,
  );

  if (mock) {
    console.log("\nMock run: nothing was saved.");
    return;
  }

  // Save to the database.
  let runId: string | null = null;
  try {
    runId = await saveRun(await getDb(), run);
    console.log(`\nSaved run ${runId}`);
  } catch (error) {
    console.log(
      `\nCould not save to the database (${(error as Error).message}). The file and README below are still updated.`,
    );
  }

  if (partial) {
    console.log("Partial run: latest.json and the README were not changed.");
    return;
  }

  const results = path.join(process.cwd(), "eval", "results");
  mkdirSync(results, { recursive: true });
  writeFileSync(
    path.join(results, "latest.json"),
    `${JSON.stringify(
      {
        runId,
        configVersion: run.configVersion,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        summary: run.summary,
        results: run.outcomes.map((o) => ({
          ...o.metrics,
          finalPrompt: o.finalPrompt,
        })),
      },
      null,
      2,
    )}\n`,
  );
  console.log("Wrote eval/results/latest.json");

  const readmePath = path.join(process.cwd(), "README.md");
  const readme = readFileSync(readmePath, "utf8");
  const updated = replaceEvalBlock(
    readme,
    renderEvalMarkdown({
      configVersion: run.configVersion,
      ranAt: run.finishedAt,
      summary: run.summary,
      cases: metrics,
    }),
  );
  // Keep the repo's formatting check green after the table is written.
  const prettierConfig = (await resolveConfig(readmePath)) ?? {};
  writeFileSync(
    readmePath,
    await format(updated, { ...prettierConfig, filepath: readmePath }),
  );
  console.log("Updated the results table in README.md");
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
