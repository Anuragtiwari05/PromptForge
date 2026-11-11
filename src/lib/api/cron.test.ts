import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as cleanupRoute } from "@/app/api/cron/cleanup/route";
import { getDb, resetDbForTests } from "@/db/client";
import { llmCalls, sessions } from "@/db/schema";
import { resetServerEnvCache } from "@/env";
import { cleanupOldRows } from "@/lib/api/cron";

const ENV_KEYS = ["LLM_MOCK", "DATABASE_URL", "CRON_SECRET"] as const;
const saved: Record<string, string | undefined> = {};
const SECRET = "test-cron-secret-0123456789";

beforeAll(async () => {
  for (const key of ENV_KEYS) saved[key] = process.env[key];
  Object.assign(process.env, { LLM_MOCK: "1", DATABASE_URL: "" });
  process.env.CRON_SECRET = SECRET;
  resetServerEnvCache();
  resetDbForTests();
  await getDb();
}, 60_000);

afterAll(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  resetServerEnvCache();
  resetDbForTests();
});

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
const call = (authorization?: string) =>
  cleanupRoute(
    new Request("http://localhost:3000/api/cron/cleanup", {
      headers: authorization ? { authorization } : {},
    }),
  );

describe("cleanup job", () => {
  it("refuses a request without the right secret", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call(`Basic ${SECRET}`)).status).toBe(401);
    expect((await call(`Bearer ${SECRET}x`)).status).toBe(401);
  });

  it("refuses everything when no secret is configured", async () => {
    delete process.env.CRON_SECRET;
    resetServerEnvCache();
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503);
    process.env.CRON_SECRET = SECRET;
    resetServerEnvCache();
  });

  it("deletes sessions older than 7 days and AI calls older than 30, and nothing newer", async () => {
    const db = await getDb();
    const base = { tokenHash: "h", ipHash: "i", originalInput: "an idea" };
    const [oldSession, freshSession] = await db
      .insert(sessions)
      .values([
        { ...base, createdAt: daysAgo(9), updatedAt: daysAgo(8) },
        { ...base, createdAt: daysAgo(9), updatedAt: daysAgo(6) },
      ])
      .returning({ id: sessions.id });
    const callBase = {
      ipHash: "i",
      purpose: "clarify",
      provider: "groq",
      model: "m",
      latencyMs: 1,
      status: "ok",
    };
    await db.insert(llmCalls).values([
      { ...callBase, createdAt: daysAgo(31) },
      { ...callBase, createdAt: daysAgo(29) },
    ]);

    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      deleted: { sessions: 1, llmCalls: 1 },
    });

    expect(
      await db.select().from(sessions).where(eq(sessions.id, oldSession.id)),
    ).toHaveLength(0);
    expect(
      await db.select().from(sessions).where(eq(sessions.id, freshSession.id)),
    ).toHaveLength(1);
    expect(await db.select().from(llmCalls)).toHaveLength(1);

    // Running it again finds nothing more.
    expect(await cleanupOldRows(db)).toEqual({ sessions: 0, llmCalls: 0 });
  });
});
