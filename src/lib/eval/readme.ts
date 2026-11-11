import type { CaseMetrics, RunSummary } from "@/lib/eval/types";

export const EVAL_START = "<!-- EVAL:START -->";
export const EVAL_END = "<!-- EVAL:END -->";

const pct = (value: number | null) =>
  value === null ? "n/a" : `${Math.round(value * 100)}%`;
const num = (value: number | null) => (value === null ? "n/a" : String(value));

/** The README's results block: a summary line and one row per case. */
export function renderEvalMarkdown(args: {
  configVersion: string;
  ranAt: Date;
  summary: RunSummary;
  cases: CaseMetrics[];
}): string {
  const { summary } = args;
  const rows = args.cases.map((c) =>
    c.status === "ok"
      ? `| ${c.name} | ${c.language} | ${c.target} | ${num(c.score)} | ${pct(c.coverage)} | ${c.languageMatch === null ? "n/a" : c.languageMatch ? "yes" : "no"} | ${c.hallucination ? "yes" : "no"} | ${c.questionsAsked} |`
      : `| ${c.name} | ${c.language} | ${c.target} | failed | | | | |`,
  );
  return [
    `Config \`${args.configVersion}\`, run on ${args.ranAt.toISOString().slice(0, 10)}. ` +
      `Average score **${num(summary.avgScore)}** / 100, coverage **${pct(summary.avgCoverage)}**, ` +
      `language match **${pct(summary.languageMatchRate)}**, ` +
      `${summary.hallucinations} case${summary.hallucinations === 1 ? "" : "s"} with invented details, ` +
      `${summary.completed} of ${summary.cases} cases completed.`,
    "",
    "| Case | Language | Tool | Score | Coverage | Language match | Invented details | Questions |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows,
  ].join("\n");
}

/** Put `markdown` between the EVAL markers. Throws if the markers are missing. */
export function replaceEvalBlock(readme: string, markdown: string): string {
  const start = readme.indexOf(EVAL_START);
  const end = readme.indexOf(EVAL_END);
  if (start < 0 || end < start) {
    throw new Error(
      `README.md needs ${EVAL_START} and ${EVAL_END} markers to update the results.`,
    );
  }
  return `${readme.slice(0, start + EVAL_START.length)}\n${markdown}\n${readme.slice(end)}`;
}
