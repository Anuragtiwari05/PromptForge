import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { evalCaseSchema, type EvalCase } from "@/lib/eval/types";

export function defaultCasesDir(): string {
  return path.join(process.cwd(), "eval", "cases");
}

/** Load every test case in eval/cases/, in file name order. Throws on an invalid file. */
export function loadCases(dir = defaultCasesDir()): EvalCase[] {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort();
  const cases = files.map((name) => {
    const parsed = evalCaseSchema.safeParse(
      JSON.parse(readFileSync(path.join(dir, name), "utf8")),
    );
    if (!parsed.success) {
      throw new Error(
        `eval/cases/${name} is not a valid test case: ${parsed.error.issues
          .map((i) => `${i.path.join(".") || "(root)"} ${i.message}`)
          .join("; ")}`,
      );
    }
    return parsed.data;
  });
  const ids = cases.map((c) => c.id);
  const duplicate = ids.find((id, i) => ids.indexOf(id) !== i);
  if (duplicate) throw new Error(`Two test cases share the id "${duplicate}".`);
  return cases;
}

/** Pick cases by id (comma separated list already split). Unknown ids are an error. */
export function selectCases(all: EvalCase[], ids: string[] | null): EvalCase[] {
  if (!ids || ids.length === 0) return all;
  const find = (id: string) =>
    all.find((c) => c.id === id || c.id.replace(/^\d+-/, "") === id);
  const unknown = ids.filter((id) => !find(id));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown case id${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}. Available: ${all
        .map((c) => c.id)
        .join(", ")}.`,
    );
  }
  return ids.map((id) => find(id)!);
}
