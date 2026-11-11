import type { EvalLanguage, Script } from "@/lib/eval/types";

/** The script each test language is written in. */
export const EXPECTED_SCRIPT: Record<EvalLanguage, Script> = {
  en: "Latin",
  "hi-Latn": "Latin",
  hi: "Devanagari",
  ta: "Tamil",
  te: "Telugu",
};

const PATTERNS: Record<Script, RegExp> = {
  Latin: /\p{Script=Latin}/gu,
  Devanagari: /\p{Script=Devanagari}/gu,
  Tamil: /\p{Script=Tamil}/gu,
  Telugu: /\p{Script=Telugu}/gu,
};

const count = (text: string, pattern: RegExp) =>
  (text.match(pattern) ?? []).length;

/**
 * The script most of the letters in a text are written in, using Unicode
 * ranges. Null when there are no letters at all. Words like "API" inside a
 * Hindi sentence are few, so the script with the most letters wins.
 */
export function detectScript(text: string): Script | "Other" | null {
  let best: Script | null = null;
  let bestCount = 0;
  for (const script of Object.keys(PATTERNS) as Script[]) {
    const found = count(text, PATTERNS[script]);
    if (found > bestCount) {
      best = script;
      bestCount = found;
    }
  }
  if (best) return best;
  // Letters in some other script (Bengali, Arabic ...) are "Other".
  return /\p{L}/u.test(text) ? "Other" : null;
}

/** True when the text is mostly in the script the idea's language uses. */
export function scriptMatches(language: EvalLanguage, text: string): boolean {
  return detectScript(text) === EXPECTED_SCRIPT[language];
}
