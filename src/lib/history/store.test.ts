import { describe, expect, it } from "vitest";
import {
  MAX_HISTORY,
  parseHistory,
  removeEntry,
  upsertEntry,
  withShare,
  type HistoryEntry,
  type HistoryUpdate,
} from "@/lib/history/store";

const pet = {
  persona: {
    role: "Senior engineer",
    expertise: ["TypeScript"],
    tone: "Direct",
  },
  environment: {
    project: "Expense tracker",
    stack: ["Next.js"],
    existing_code: "None",
    users: "Individuals",
    constraints: [],
    assumptions: [],
  },
  task: {
    goal: "Build a tracker",
    requirements: ["Add expenses"],
    steps: ["Plan", "Build"],
    acceptance_criteria: ["Totals are right"],
    out_of_scope: [],
    output_format: "Markdown",
  },
};

function update(n: number, overrides: Partial<HistoryUpdate> = {}) {
  return {
    sessionId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    token: `token-${n}-xxxxxxxxxx`,
    title: `Prompt ${n}`,
    target: "cursor",
    score: 80,
    content: `content ${n}`,
    pet,
    updatedAt: new Date(2026, 0, 1, 0, 0, n).toISOString(),
    ...overrides,
  } as HistoryUpdate;
}

describe("history store", () => {
  it("keeps only the 50 most recent entries, newest first", () => {
    let entries: HistoryEntry[] = [];
    for (let n = 1; n <= MAX_HISTORY + 5; n++) {
      entries = upsertEntry(entries, update(n));
    }
    expect(entries).toHaveLength(MAX_HISTORY);
    expect(entries[0]?.title).toBe(`Prompt ${MAX_HISTORY + 5}`);
    expect(entries.at(-1)?.title).toBe("Prompt 6");
  });

  it("updates an existing session instead of adding a duplicate", () => {
    let entries = upsertEntry([], update(1));
    entries = upsertEntry(entries, update(2));
    entries = upsertEntry(
      entries,
      update(1, { score: 92, content: "better content" }),
    );

    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      title: "Prompt 1",
      score: 92,
      content: "better content",
    });
  });

  it("keeps a share link when the entry is updated", () => {
    const first = update(1);
    let entries = upsertEntry([], first);
    entries = withShare(entries, first.sessionId, 2, {
      slug: "abcdefghijklmnop",
      deleteToken: "pfd_secret",
    });
    entries = upsertEntry(entries, update(1, { content: "newer" }));

    expect(entries[0]?.shares["2"]?.slug).toBe("abcdefghijklmnop");
    expect(withShare(entries, first.sessionId, 2, null)[0]?.shares).toEqual({});
  });

  it("removes one entry", () => {
    const entries = [update(1), update(2)].reduce<HistoryEntry[]>(
      (list, item) => upsertEntry(list, item),
      [],
    );
    expect(removeEntry(entries, update(1).sessionId)).toHaveLength(1);
  });

  it("ignores damaged storage instead of throwing", () => {
    expect(parseHistory(null)).toEqual([]);
    expect(parseHistory("not json")).toEqual([]);
    expect(parseHistory(JSON.stringify([{ title: "no id" }]))).toEqual([]);
    const good = upsertEntry([], update(1));
    expect(parseHistory(JSON.stringify([...good, { bad: true }]))).toHaveLength(
      1,
    );
  });
});
