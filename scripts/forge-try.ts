/**
 * pnpm forge:try "<idea>" --target claude
 *
 * Runs the whole pipeline with your real keys and prints each stage: the
 * clarifier, the PET object, the final prompt (streamed), the hard checks and
 * the score. Every question is answered "You decide". No database is touched.
 *
 *   pnpm forge:try "Build a REST API for a library system" --target claude
 *   pnpm forge:try "mujhe ek expense tracker banana hai" --target chatgpt
 *
 * Targets: claude, chatgpt, claude_code, cursor, github_copilot, generic.
 */
import { loadEnvConfig } from "@next/env";
import { EnvError, getServerEnv, resetServerEnvCache } from "@/env";
import { runHardChecks } from "@/lib/forge/checks";
import { TARGETS, type Target } from "@/lib/forge/schemas";
import { runClarifier } from "@/lib/prompts/clarifier";
import { judgePrompt } from "@/lib/prompts/judge";
import { buildPet } from "@/lib/prompts/pet";
import { streamPrompt } from "@/lib/prompts/prompt-builder";
import { buildAssumptions } from "@/lib/session/assumptions";
import type { RoundRecord } from "@/lib/session/schemas";

loadEnvConfig(process.cwd());

const quiet = { log: () => undefined };

function parseArgs() {
  const args = process.argv.slice(2);
  const targetIndex = args.indexOf("--target");
  const target = (
    targetIndex >= 0 ? args[targetIndex + 1] : "claude"
  ) as Target;
  const idea = args
    .filter((a, i) => !a.startsWith("--") && i !== targetIndex + 1)
    .join(" ")
    .trim();
  return { idea, target };
}

const heading = (text: string) => console.log(`\n=== ${text} ===`);

async function main(): Promise<void> {
  const { idea, target } = parseArgs();
  if (!idea || !TARGETS.includes(target)) {
    console.log(
      'Usage: pnpm forge:try "<idea>" --target <claude|chatgpt|claude_code|cursor|github_copilot|generic>',
    );
    process.exit(1);
  }

  // Always the real providers, whatever LLM_MOCK says in .env.local.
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

  heading("1. Clarify (every question answered with You decide)");
  const clarified = await runClarifier(
    { input: idea, round: 1, enforceScript: true },
    quiet,
  );
  if (!clarified.ok) {
    console.log(`FAIL  ${clarified.error.code}: ${clarified.error.message}`);
    process.exit(1);
  }
  const { result } = clarified;
  const round: RoundRecord = {
    round: 1,
    questions: result.questions,
    missingInfo: result.missingInfo,
    assumptions: result.assumptions,
    targetQuestionText: result.targetQuestionText,
    youDecideLabel: result.youDecideLabel,
    answers: result.questions.map((q) => ({
      questionId: q.id,
      values: [],
      youDecide: true,
    })),
  };
  console.log(
    `Language: ${result.detectedLanguage.name} (${result.detectedLanguage.script}), ${result.questions.length} questions, task type ${result.taskType}`,
  );

  heading("2. PET object");
  const input = {
    originalInput: idea,
    contextText: null,
    understoodGoal: result.understoodGoal,
    taskType: result.taskType,
    languageName: `${result.detectedLanguage.name} (${result.detectedLanguage.script})`,
    target,
    rounds: [round],
    assumptions: buildAssumptions({ rounds: [round], skipped: false }),
  };
  const started = Date.now();
  const built = await buildPet(input, {}, quiet);
  if (!built.ok) {
    console.log(`FAIL  ${built.error.code}: ${built.error.message}`);
    process.exit(1);
  }
  console.log(JSON.stringify(built.pet, null, 2));
  console.log(
    `(${built.meta.provider}, ${built.meta.model}, ${Date.now() - started} ms)`,
  );

  heading(`3. Final prompt for ${target} (streamed)`);
  const stream = streamPrompt({ pet: built.pet, target }, quiet);
  let prompt = "";
  try {
    for await (const chunk of stream.textStream) {
      prompt += chunk;
      process.stdout.write(chunk);
    }
  } catch (error) {
    console.log(`\nFAIL  stream stopped: ${(error as Error).message}`);
    process.exit(1);
  }
  prompt = prompt.trim();
  const streamed = await stream.result;
  if (streamed.ok)
    console.log(
      `\n(${streamed.meta.provider}, ${streamed.meta.model}, ${streamed.meta.latencyMs} ms)`,
    );

  heading("4. Hard checks");
  for (const check of runHardChecks(prompt, target)) {
    console.log(
      `${check.passed ? "PASS" : "FAIL"}  ${check.label.padEnd(24)} ${check.detail}`,
    );
  }

  heading("5. Score (judge)");
  const judged = await judgePrompt(
    { idea, rounds: [round], target, prompt },
    quiet,
  );
  if (!judged.ok) {
    console.log(`FAIL  ${judged.error.code}: ${judged.error.message}`);
    process.exit(1);
  }
  for (const c of judged.score.criteria) {
    console.log(
      `${String(c.score).padStart(2)}/10  (weight ${String(c.weight).padStart(2)})  ${c.label.padEnd(34)} ${c.evidence}`,
    );
  }
  console.log(`\nOverall: ${judged.score.overall} / 100`);
  for (const s of judged.score.suggestions)
    console.log(`Suggestion: ${s.title}: ${s.instruction}`);
}

void main();
