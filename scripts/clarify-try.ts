/**
 * pnpm clarify:try "<idea>"
 *
 * Runs the real clarifier (Groq, with Gemini as the fallback) on one idea and
 * prints what it understood and what it would ask. Use it to try different
 * languages quickly. No session is created and no database is touched.
 *
 *   pnpm clarify:try "mujhe ek expense tracker banana hai"
 *   pnpm clarify:try "எனக்கு ஒரு ரெசிபி ஆப் வேண்டும்" --json
 *
 * Real calls are made even if LLM_MOCK=1 in .env.local; the file is not changed.
 */
import { loadEnvConfig } from "@next/env";
import { EnvError, getServerEnv, resetServerEnvCache } from "@/env";
import { runClarifier } from "@/lib/prompts/clarifier";

loadEnvConfig(process.cwd());

function redact(text: string): string {
  const env = process.env;
  let out = text;
  for (const key of ["GROQ_API_KEY", "GEMINI_API_KEY", "DATABASE_URL"]) {
    const value = env[key];
    if (value) out = out.split(value).join("***");
  }
  return out.slice(0, 400);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const asJson = args.includes("--json");
  const input = args
    .filter((arg) => !arg.startsWith("--"))
    .join(" ")
    .trim();

  if (input.length === 0) {
    console.log(
      'Usage: pnpm clarify:try "<your idea in any language>" [--json]',
    );
    process.exit(1);
  }

  // Always use the real providers for this tool.
  process.env.LLM_MOCK = "0";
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

  const outcome = await runClarifier(
    { input, round: 1, enforceScript: true },
    { log: () => undefined },
  );

  if (!outcome.ok) {
    console.log(
      `FAIL  ${outcome.error.code}: ${redact(outcome.error.message)}`,
    );
    process.exit(1);
  }

  const { result, meta } = outcome;
  if (asJson) {
    console.log(JSON.stringify({ result, meta }, null, 2));
    return;
  }

  const lang = result.detectedLanguage;
  console.log(`Idea:       ${input}`);
  console.log(`Language:   ${lang.name} (${lang.code}, ${lang.script} script)`);
  console.log(`Goal:       ${result.understoodGoal}`);
  console.log(`Task type:  ${result.taskType}`);
  console.log(`Status:     ${result.status}`);
  console.log(
    `Answered by ${meta.provider} (${meta.model}) in ${meta.latencyMs} ms${meta.usedFallback ? ", via fallback" : ""}`,
  );

  console.log(`\nQuestions (${result.questions.length}):`);
  if (result.questions.length === 0) console.log("  none: the idea is ready");
  for (const [index, q] of result.questions.entries()) {
    console.log(`\n  ${index + 1}. [${q.topic}, ${q.type}] ${q.text}`);
    if (q.why) console.log(`     why: ${q.why}`);
    if (q.options.length > 0)
      console.log(`     options: ${q.options.join("  |  ")}`);
  }

  console.log(`\nMissing info: ${result.missingInfo.join("; ") || "none"}`);
  console.log(`Assumptions:  ${result.assumptions.join("; ") || "none"}`);
  console.log(`Tool question: ${result.targetQuestionText}`);
  console.log(`"You decide":  ${result.youDecideLabel}`);
}

void main();
