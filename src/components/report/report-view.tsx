"use client";

import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { QualityReport } from "@/lib/eval/report";
import { countUp } from "@/lib/motion";
import { TARGET_INFO } from "@/lib/session/schemas";

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  "hi-Latn": "Hinglish",
  hi: "Hindi",
  ta: "Tamil",
  te: "Telugu",
};

/** A number that counts up from 0 the first time it scrolls into view. */
function Stat({
  label,
  value,
  suffix = "",
}: {
  label: string;
  value: number;
  suffix?: string;
}) {
  const reduced = useReducedMotion() ?? false;
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  // The final value is what the server renders, so the page is right without JavaScript.
  const [shown, setShown] = useState(value);

  useEffect(() => {
    if (!inView || reduced) return;
    const counter = countUp(0, value, setShown, false);
    return () => counter.stop();
  }, [inView, reduced, value]);

  return (
    <div ref={ref} className="flex flex-col gap-1.5">
      <dt className="order-2 text-sm text-muted-foreground">{label}</dt>
      <dd className="order-1 text-5xl leading-none font-semibold tracking-tight tabular-nums">
        {shown}
        {suffix}
      </dd>
    </div>
  );
}

const percent = (value: number | null) =>
  value === null ? null : Math.round(value * 100);

export function ReportView({ report }: { report: QualityReport }) {
  const { summary } = report;
  const score = summary.avgScore === null ? null : Math.round(summary.avgScore);
  const coverage = percent(summary.avgCoverage);
  const language = percent(summary.languageMatchRate);
  const ranOn = new Date(report.ranAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <section
      aria-labelledby="report-title"
      data-testid="quality-report"
      className="flex flex-col gap-8 border-t border-line pt-10 sm:gap-10 sm:pt-14"
    >
      <div className="flex flex-col gap-3">
        <h2 id="report-title" className="text-headline font-semibold">
          How PromptForge is tested
        </h2>
        <p className="max-w-[60ch] text-muted-foreground">
          Every version is tested on the same {summary.cases} ideas. A simulated
          user answers PromptForge&apos;s questions, and a separate AI scores
          the final prompt.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
        {score !== null && (
          <Stat label="Average quality score, out of 100" value={score} />
        )}
        {coverage !== null && (
          <Stat
            label="Average coverage of what you asked for"
            value={coverage}
            suffix="%"
          />
        )}
        {language !== null && (
          <Stat
            label="Questions in the idea's own script"
            value={language}
            suffix="%"
          />
        )}
        <Stat label="Test cases" value={summary.cases} />
      </dl>

      <div className="overflow-x-auto rounded-md border border-line">
        <table className="w-full min-w-[20rem] text-left text-sm">
          <caption className="sr-only">Score for each test case</caption>
          <thead className="border-b border-line bg-surface text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2.5 font-medium sm:px-4">
                Case
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium sm:px-4">
                Language
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium sm:px-4">
                Tool
              </th>
              <th
                scope="col"
                className="px-3 py-2.5 text-right font-medium sm:px-4"
              >
                Score
              </th>
            </tr>
          </thead>
          <tbody>
            {report.cases.map((row) => (
              <tr key={row.id} className="border-b border-line last:border-b-0">
                <th scope="row" className="px-3 py-2.5 font-normal sm:px-4">
                  {row.name}
                </th>
                <td className="px-3 py-2.5 text-muted-foreground sm:px-4">
                  {LANGUAGE_NAMES[row.language] ?? row.language}
                </td>
                <td className="px-3 py-2.5 text-muted-foreground sm:px-4">
                  {TARGET_INFO[row.target as keyof typeof TARGET_INFO]?.name ??
                    row.target}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums sm:px-4">
                  {row.score ?? "Failed"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-sm text-muted-foreground">
        Prompt config {report.configVersion}. Last run {ranOn}.
      </p>
    </section>
  );
}
