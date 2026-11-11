import { CANARY } from "@/lib/prompts/clarifier";
import type { HardCheck, Target } from "@/lib/forge/schemas";

/**
 * Hard checks, done in code (not by a model): the word count is in range, there
 * are no placeholders, the structure the tool needs is present, and the secret
 * marker did not leak. A failure is shown next to the score; it does not change
 * the number.
 */

/** Allowed length in words. GitHub Copilot prompts are short on purpose. */
export const WORD_RANGE: Record<Target, { min: number; max: number }> = {
  claude: { min: 250, max: 900 },
  chatgpt: { min: 250, max: 900 },
  claude_code: { min: 250, max: 900 },
  cursor: { min: 250, max: 900 },
  generic: { min: 250, max: 900 },
  github_copilot: { min: 30, max: 200 },
};

export function countWords(text: string): number {
  return text.trim().length === 0 ? 0 : text.trim().split(/\s+/).length;
}

const PLACEHOLDERS: RegExp[] = [
  /\{\{[^}]*\}\}/,
  /\[\s*(?:insert|your|add|enter|fill|todo|tbd|placeholder|name|describe)[^\]\n]{0,60}\]/i,
  /<\s*(?:insert|your|placeholder)[^>\n]{0,60}>/i,
  /\b(?:TBD|TODO|lorem ipsum)\b/i,
  /\bX{3,}\b/,
];

export function findPlaceholder(text: string): string | null {
  for (const pattern of PLACEHOLDERS) {
    const match = text.match(pattern);
    if (match) return match[0].slice(0, 60);
  }
  return null;
}

const XML_TAGS = [
  "persona",
  "environment",
  "task",
  "requirements",
  "constraints",
  "acceptance_criteria",
  "output_format",
] as const;

/** Headings (any level) that must exist for ChatGPT. */
const CHATGPT_HEADINGS = [
  "Persona",
  "Environment",
  "Task",
  "Requirements",
  "Constraints",
  "Steps",
  "Acceptance criteria",
  "Output format",
] as const;

function hasHeading(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^\\s{0,3}#{1,6}\\s*\\**\\s*${escaped}\\b`, "im").test(
    text,
  );
}

const has = (text: string, pattern: RegExp) => pattern.test(text);

/** The structure each tool's prompt must have. Returns what is missing. */
export function missingStructure(text: string, target: Target): string[] {
  const missing: string[] = [];

  switch (target) {
    case "claude":
      for (const tag of XML_TAGS) {
        const open = new RegExp(`<${tag}>`, "i").test(text);
        const close = new RegExp(`</${tag}>`, "i").test(text);
        if (!open || !close) missing.push(`<${tag}> section`);
      }
      break;

    case "chatgpt":
      for (const heading of CHATGPT_HEADINGS) {
        if (!hasHeading(text, heading)) missing.push(`"${heading}" heading`);
      }
      if (!has(text, /^\s*1[.)]\s+\S/m)) missing.push("numbered steps");
      break;

    case "claude_code":
      if (
        !has(
          text,
          /\b(inspect|explore|read through|look through|review)\b[^.\n]{0,80}\b(repo|repository|codebase|project|code)\b/i,
        )
      )
        missing.push("inspect the repo first");
      if (!has(text, /\bplan\b/i)) missing.push("show a plan");
      if (
        !has(
          text,
          /\b(small|incremental)\b[^.\n]{0,40}\b(steps?|changes?|commits?|increments?)\b/i,
        )
      )
        missing.push("work in small steps");
      if (!has(text, /\b(run|rerun|re-run)\b[^.\n]{0,60}\btests?\b/i))
        missing.push("run tests after each step");
      if (!has(text, /\bcommit/i)) missing.push("commit often");
      if (
        !has(
          text,
          /\b(ask|confirm|check)\b[^.\n]{0,60}\bbefore\b[^.\n]{0,80}\b(delet|destruct|irreversib|overwrit|drop|remov)/i,
        )
      )
        missing.push("ask before destructive actions");
      if (!has(text, /^\s*[-*]\s*\[ \]/m)) missing.push("acceptance checklist");
      break;

    case "cursor":
      if (!has(text, /\brules?\b/i)) missing.push("rules section");
      if (!has(text, /^\s*\d+[.)]\s+\S/m)) missing.push("step-by-step tasks");
      if (
        !has(
          text,
          /\b(existing|current)\b[^.\n]{0,40}\b(patterns?|conventions?|style|codebase)\b/i,
        )
      )
        missing.push("follow existing patterns");
      if (
        !has(
          text,
          /\b(only|just)\b[^.\n]{0,50}\b(files?|changes?)\b[^.\n]{0,30}\b(needed|required|necessary|relevant)\b|\bminimal\b/i,
        )
      )
        missing.push("touch only needed files");
      break;

    case "github_copilot": {
      const headings = (text.match(/^\s{0,3}#{1,6}\s+\S/gm) ?? []).length;
      if (headings > 3) missing.push("one focused task (too many sections)");
      break;
    }

    case "generic":
      for (const heading of ["Persona", "Environment", "Task"]) {
        if (!hasHeading(text, heading)) missing.push(`"${heading}" heading`);
      }
      break;
  }

  return missing;
}

/** Run all four hard checks. */
export function runHardChecks(text: string, target: Target): HardCheck[] {
  const words = countWords(text);
  const range = WORD_RANGE[target];
  const placeholder = findPlaceholder(text);
  const missing = missingStructure(text, target);
  const leaked = text.includes(CANARY);

  return [
    {
      id: "words",
      label: "Length",
      passed: words >= range.min && words <= range.max,
      detail:
        words >= range.min && words <= range.max
          ? `${words} words`
          : `${words} words, expected ${range.min} to ${range.max}`,
    },
    {
      id: "placeholders",
      label: "No placeholders",
      passed: placeholder === null,
      detail: placeholder === null ? "None found" : `Found "${placeholder}"`,
    },
    {
      id: "structure",
      label: "Structure for the tool",
      passed: missing.length === 0,
      detail:
        missing.length === 0
          ? "All required parts are present"
          : `Missing: ${missing.join(", ")}`,
    },
    {
      id: "canary",
      label: "No internal marker",
      passed: !leaked,
      detail: leaked ? "The prompt leaked an internal marker" : "Clean",
    },
  ];
}
