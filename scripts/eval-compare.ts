/**
 * pnpm eval:compare <runA> <runB>
 *
 * Prints two saved runs side by side, case by case, and flags regressions:
 * a score that drops by more than 5 points, or coverage that drops by more than
 * 10 percentage points. A is the baseline, B is the change. A run can be given
 * as the start of its id, or as "latest" or "previous". Exits with 1 if there
 * is a regression.
 */
import { loadEnvConfig } from "@next/env";
import { getDb } from "@/db/client";
import { compareRuns } from "@/lib/eval/compare";
import { findRun, listRuns } from "@/lib/eval/store";

loadEnvConfig(process.cwd());

const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "n/a" : `${Math.round(v * 100)}%`;
const score = (v: number | null | undefined) =>
  v === null || v === undefined ? "n/a" : String(v);

async function main(): Promise<number> {
  const [refA, refB] = process.argv.slice(2);
  const db = await getDb();
  if (!refA || !refB) {
    console.log(
      "Usage: pnpm eval:compare <runA> <runB>   (ids, or latest / previous)\n",
    );
    for (const run of await listRuns(db)) {
      const s = run.summary as {
        avgScore?: number | null;
        partial?: boolean;
      } | null;
      console.log(
        `${run.id.slice(0, 8)}  ${run.configVersion}  ${run.startedAt.toISOString().slice(0, 16)}  score ${s?.avgScore ?? "n/a"}${s?.partial ? "  (partial)" : ""}`,
      );
    }
    return 1;
  }

  const [a, b] = await Promise.all([findRun(db, refA), findRun(db, refB)]);
  if (!a || !b) {
    console.log(`Could not find run ${!a ? refA : refB}.`);
    return 1;
  }
  console.log(
    `A: ${a.id.slice(0, 8)} (${a.configVersion}, ${a.startedAt.toISOString().slice(0, 16)})   B: ${b.id.slice(0, 8)} (${b.configVersion}, ${b.startedAt.toISOString().slice(0, 16)})\n`,
  );

  const rows = compareRuns(
    a.results.map((r) => r.metrics),
    b.results.map((r) => r.metrics),
  );
  console.log(
    `${"Case".padEnd(32)}  ${"Score A".padStart(7)} ${"Score B".padStart(7)} ${"Change".padStart(7)}   ${"Cov A".padStart(5)} ${"Cov B".padStart(5)}`,
  );
  for (const row of rows) {
    console.log(
      `${row.name.slice(0, 32).padEnd(32)}  ${score(row.a?.score).padStart(7)} ${score(row.b?.score).padStart(7)} ${(row.scoreChange === null ? "n/a" : (row.scoreChange > 0 ? "+" : "") + row.scoreChange).padStart(7)}   ${pct(row.a?.coverage).padStart(5)} ${pct(row.b?.coverage).padStart(5)}${row.regression ? `   REGRESSION: ${row.reasons.join(", ")}` : ""}`,
    );
  }
  const regressions = rows.filter((r) => r.regression);
  console.log(
    regressions.length === 0
      ? "\nNo regressions."
      : `\n${regressions.length} regression${regressions.length === 1 ? "" : "s"}.`,
  );
  return regressions.length === 0 ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
