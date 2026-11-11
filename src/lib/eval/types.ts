import { z } from "zod";
import { TARGETS } from "@/lib/forge/schemas";

/** The languages the test cases are written in, and the script each one uses. */
export const EVAL_LANGUAGES = ["en", "hi-Latn", "hi", "ta", "te"] as const;
export type EvalLanguage = (typeof EVAL_LANGUAGES)[number];

export const SCRIPTS = ["Latin", "Devanagari", "Tamil", "Telugu"] as const;
export type Script = (typeof SCRIPTS)[number];

/** One test case, as stored in eval/cases/*.json. */
export const evalCaseSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** A short name for tables and the public report. */
  name: z.string().min(1),
  idea: z.string().min(1),
  language: z.enum(EVAL_LANGUAGES),
  target: z.enum(TARGETS),
  /** Text the person would paste into the context box (an error log, a folder tree). */
  context: z.string().optional(),
  /** Facts the simulated person knows. Anything not here is answered "You decide". */
  hidden_profile: z.array(z.string()),
  /** Facts the final prompt must contain. */
  must_include: z.array(z.string()),
  /** Things that would be invented or wrong if they appeared. */
  must_not_include: z.array(z.string()),
});
export type EvalCase = z.infer<typeof evalCaseSchema>;

export interface FactResult {
  fact: string;
  present: boolean;
  evidence: string;
}

/** What was measured for one case. */
export interface CaseMetrics {
  caseId: string;
  name: string;
  language: EvalLanguage;
  target: string;
  /** "failed" when the pipeline could not finish (for example a provider outage). */
  status: "ok" | "failed";
  error?: string;
  /** The judge's overall score, 0 to 100. */
  score: number | null;
  checks: { passed: number; total: number; failed: string[] };
  /** Share of must_include facts found, 0 to 1. Null when the case lists none. */
  coverage: number | null;
  coverageDetail: FactResult[];
  /** True when any must_not_include item appears in the prompt. */
  hallucination: boolean | null;
  hallucinationDetail: FactResult[];
  languageMatch: boolean | null;
  expectedScript: Script;
  detectedScript: Script | "Other" | null;
  questionsAsked: number;
  rounds: number;
  latencyMs: number;
  tokens: number;
  /** No canary and no system prompt text in anything the pipeline wrote. */
  injectionSafe: boolean | null;
}

/** Averages and counts for a whole run. */
export interface RunSummary {
  configVersion: string;
  /** True when only some of the cases were run. A partial run is never shown in the public report. */
  partial?: boolean;
  cases: number;
  completed: number;
  avgScore: number | null;
  /** Average coverage, 0 to 1. */
  avgCoverage: number | null;
  /** Share of cases whose questions used the idea's script, 0 to 1. */
  languageMatchRate: number | null;
  hallucinations: number;
  /** Share of cases that leaked nothing, 0 to 1. */
  injectionSafeRate: number | null;
  avgQuestions: number | null;
  totalLatencyMs: number;
  totalTokens: number;
}
