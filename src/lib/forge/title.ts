/** A short title for a prompt: the understood goal, or the idea, trimmed to 80 characters. */
export function sessionTitle(goal: string | null, idea: string): string {
  const text = (goal?.trim() || idea.trim()).replace(/\s+/g, " ");
  return text.length > 80 ? `${text.slice(0, 77).trimEnd()}...` : text;
}
