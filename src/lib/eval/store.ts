import { desc, eq, isNotNull, like, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { evalResults, evalRuns } from "@/db/schema";
import type { EvalRun } from "@/lib/eval/runner";
import type { CaseMetrics, RunSummary } from "@/lib/eval/types";

export interface StoredRun {
  id: string;
  configVersion: string;
  startedAt: Date;
  finishedAt: Date | null;
  summary: RunSummary | null;
  results: { caseId: string; metrics: CaseMetrics; finalPrompt: string }[];
}

/** Save a finished run and its per-case results. Returns the new run id. */
export async function saveRun(db: Database, run: EvalRun): Promise<string> {
  const [row] = await db
    .insert(evalRuns)
    .values({
      configVersion: run.configVersion,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      summary: run.summary,
    })
    .returning({ id: evalRuns.id });
  if (run.outcomes.length > 0) {
    await db.insert(evalResults).values(
      run.outcomes.map((o) => ({
        runId: row.id,
        caseId: o.metrics.caseId,
        metrics: o.metrics,
        finalPrompt: o.finalPrompt,
      })),
    );
  }
  return row.id;
}

async function withResults(
  db: Database,
  run: typeof evalRuns.$inferSelect,
): Promise<StoredRun> {
  const rows = await db
    .select()
    .from(evalResults)
    .where(eq(evalResults.runId, run.id));
  return {
    id: run.id,
    configVersion: run.configVersion,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    summary: (run.summary as RunSummary | null) ?? null,
    results: rows.map((r) => ({
      caseId: r.caseId,
      metrics: r.metrics as CaseMetrics,
      finalPrompt: r.finalPrompt,
    })),
  };
}

/**
 * Find a run by its full id, the start of its id, "latest" or "previous"
 * (the run before the latest). Null when nothing matches.
 */
export async function findRun(
  db: Database,
  ref: string,
): Promise<StoredRun | null> {
  let row: typeof evalRuns.$inferSelect | undefined;
  if (ref === "latest" || ref === "previous") {
    const rows = await db
      .select()
      .from(evalRuns)
      .where(isNotNull(evalRuns.finishedAt))
      .orderBy(desc(evalRuns.startedAt))
      .limit(2);
    row = ref === "latest" ? rows[0] : rows[1];
  } else {
    const rows = await db
      .select()
      .from(evalRuns)
      .where(like(sql`${evalRuns.id}::text`, `${ref.toLowerCase()}%`))
      .limit(2);
    if (rows.length > 1) {
      throw new Error(
        `"${ref}" matches more than one run. Use more characters.`,
      );
    }
    row = rows[0];
  }
  return row ? withResults(db, row) : null;
}

/** The latest finished run that completed at least one case, for the public report. */
export async function latestReportRun(db: Database): Promise<StoredRun | null> {
  const rows = await db
    .select()
    .from(evalRuns)
    .where(isNotNull(evalRuns.finishedAt))
    .orderBy(desc(evalRuns.startedAt))
    .limit(10);
  for (const row of rows) {
    const summary = row.summary as RunSummary | null;
    if (summary && !summary.partial && summary.completed > 0) {
      return withResults(db, row);
    }
  }
  return null;
}

export async function listRuns(db: Database, limit = 10) {
  return db
    .select({
      id: evalRuns.id,
      configVersion: evalRuns.configVersion,
      startedAt: evalRuns.startedAt,
      summary: evalRuns.summary,
    })
    .from(evalRuns)
    .orderBy(desc(evalRuns.startedAt))
    .limit(limit);
}
