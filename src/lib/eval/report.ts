import { unstable_cache } from "next/cache";
import { getDb } from "@/db/client";
import { latestReportRun } from "@/lib/eval/store";
import type { RunSummary } from "@/lib/eval/types";

/** What the home page shows about the latest Eval Lab run. All of it is real data. */
export interface QualityReport {
  configVersion: string;
  /** ISO date of the run. */
  ranAt: string;
  summary: RunSummary;
  cases: {
    id: string;
    name: string;
    language: string;
    target: string;
    score: number | null;
  }[];
}

export async function loadQualityReport(): Promise<QualityReport | null> {
  const db = await getDb();
  const run = await latestReportRun(db);
  if (!run || !run.summary) return null;
  return {
    configVersion: run.configVersion,
    ranAt: (run.finishedAt ?? run.startedAt).toISOString(),
    summary: run.summary,
    cases: run.results
      .map((r) => ({
        id: r.caseId,
        name: r.metrics.name,
        language: r.metrics.language,
        target: r.metrics.target,
        score: r.metrics.status === "ok" ? r.metrics.score : null,
      }))
      // Same order as the case files.
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}

// Only a real answer is cached (a report, or "there is no run yet"). If the
// database fails, the error is thrown out of the cached function so it is not
// stored, and the next visitor tries again instead of seeing nothing for an hour.
const cachedReport = unstable_cache(loadQualityReport, ["quality-report"], {
  revalidate: 3600,
});

/** The report, cached for an hour. A missing database or table means no report. */
export async function getQualityReport(): Promise<QualityReport | null> {
  try {
    return await cachedReport();
  } catch {
    return null;
  }
}
