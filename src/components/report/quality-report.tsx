import { ReportView } from "@/components/report/report-view";
import { getQualityReport } from "@/lib/eval/report";

/**
 * "How PromptForge is tested". Shows the latest Eval Lab run, read from the
 * database and cached for an hour. With no finished run there is nothing to
 * say, so nothing is drawn: no placeholder numbers.
 */
export async function QualityReport() {
  const report = await getQualityReport();
  if (!report) return null;
  return <ReportView report={report} />;
}
