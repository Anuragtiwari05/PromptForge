import { PGlite } from "@electric-sql/pglite";
import { count, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import * as schema from "@/db/schema";
import { llmCalls, sessions, sharedPrompts } from "@/db/schema";
import { parseServerEnv } from "@/env";
import { insertLlmCall } from "@/lib/llm/call-log";
import { guardRequest } from "@/lib/limits/guard";
import { hashIp } from "@/lib/limits/ip";
import { checkLimits, DAY_MS, MINUTE_MS } from "@/lib/limits/limits";

/**
 * Integration tests for the limits against a real Postgres engine (PGlite, an
 * in-process Postgres), with the real generated migrations applied. No
 * external database is needed, so CI runs these too.
 */

const now = new Date("2026-11-11T12:00:00.000Z");
const ago = (ms: number) => new Date(now.getTime() - ms);
const config = { dailyPrompts: 5, callsPerMinute: 10 };

let client: PGlite;
let db: Database;

beforeAll(async () => {
  client = new PGlite();
  const pglite = drizzle(client, { schema });
  await migrate(pglite, {
    migrationsFolder: path.join(process.cwd(), "drizzle"),
  });
  db = pglite as unknown as Database;
});

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await db.delete(llmCalls);
  await db.delete(sessions);
});

async function addCalls(
  ipHash: string,
  rows: Array<{ purpose?: string; status?: string; at: Date }>,
) {
  await db.insert(llmCalls).values(
    rows.map((row) => ({
      ipHash,
      purpose: row.purpose ?? "clarify",
      provider: "groq",
      model: "test",
      latencyMs: 10,
      status: row.status ?? "ok",
      createdAt: row.at,
    })),
  );
}

async function addSessions(ipHash: string, times: Date[]) {
  await db.insert(sessions).values(
    times.map((at) => ({
      tokenHash: "x",
      ipHash,
      originalInput: "an idea",
      createdAt: at,
    })),
  );
}

describe("migrations", () => {
  it("creates all three tables", async () => {
    expect((await db.select({ n: count() }).from(llmCalls))[0].n).toBe(0);
    expect((await db.select({ n: count() }).from(sessions))[0].n).toBe(0);
    expect((await db.select({ n: count() }).from(sharedPrompts))[0].n).toBe(0);
  });

  it("enforces unique, unguessable-slug storage on shared_prompts", async () => {
    const row = {
      slug: "k3Jx9aPq2mNvB7tZ",
      title: "t",
      target: "claude",
      content: "c",
      pet: { persona: "p", environment: "e", task: "t" },
    };
    await db.insert(sharedPrompts).values(row);
    await expect(db.insert(sharedPrompts).values(row)).rejects.toThrow();
    const [saved] = await db
      .select()
      .from(sharedPrompts)
      .where(eq(sharedPrompts.slug, row.slug));
    expect(saved.pet).toEqual(row.pet);
    await db.delete(sharedPrompts);
  });

  it("stores a session with sensible defaults", async () => {
    const [row] = await db
      .insert(sessions)
      .values({ tokenHash: "h", ipHash: "i", originalInput: "idea" })
      .returning();
    expect(row).toMatchObject({
      status: "collecting",
      clarifyRound: 0,
      messages: [],
      assumptions: [],
      contextText: null,
      target: null,
    });
    expect(row.createdAt).toBeInstanceOf(Date);
  });
});

describe("daily limit (sessions started)", () => {
  const ip = "ip-a";
  const start = { startsSession: true, now };

  it("allows a visitor with no history", async () => {
    expect(await checkLimits(db, ip, config, start)).toEqual({ allowed: true });
  });

  it("allows up to the limit and blocks the next session", async () => {
    await addSessions(
      ip,
      Array.from({ length: 4 }, (_, i) => ago(1000 * (i + 1))),
    );
    expect(await checkLimits(db, ip, config, start)).toEqual({ allowed: true });

    await addSessions(ip, [ago(500)]);
    const decision = await checkLimits(db, ip, config, start);
    expect(decision.allowed).toBe(false);
    if (decision.allowed) return;
    expect(decision.reason).toBe("daily");
    expect(decision.message).toBe(
      "You've used today's 5 prompts. Come back in about 24 hours.",
    );
  });

  it("tells the visitor exactly when the oldest session leaves the window", async () => {
    await addSessions(ip, [
      ago(DAY_MS - 2 * 3600 * 1000), // leaves in 2 hours
      ago(3000),
      ago(2000),
      ago(1000),
      ago(500),
    ]);
    expect(await checkLimits(db, ip, config, start)).toMatchObject({
      allowed: false,
      reason: "daily",
      retryAfterSeconds: 2 * 3600,
    });
  });

  it("ignores sessions older than 24 hours", async () => {
    await addSessions(
      ip,
      Array.from({ length: 6 }, (_, i) => ago(DAY_MS + 60_000 + i * 1000)),
    );
    expect(await checkLimits(db, ip, config, start)).toEqual({ allowed: true });
  });

  it("does not look at AI calls: only sessions count", async () => {
    await addCalls(
      ip,
      Array.from({ length: 6 }, (_, i) => ({
        purpose: "generate",
        at: ago(1000 * (i + 1) + 5 * MINUTE_MS),
      })),
    );
    expect(await checkLimits(db, ip, config, start)).toEqual({ allowed: true });
  });

  it("does not apply to calls that do not start a session", async () => {
    await addSessions(
      ip,
      Array.from({ length: 5 }, (_, i) => ago(1000 * (i + 1))),
    );
    expect(
      await checkLimits(db, ip, config, { startsSession: false, now }),
    ).toEqual({ allowed: true });
  });

  it("keeps each visitor's count separate", async () => {
    await addSessions(
      ip,
      Array.from({ length: 5 }, (_, i) => ago(1000 * (i + 1))),
    );
    expect((await checkLimits(db, ip, config, start)).allowed).toBe(false);
    expect((await checkLimits(db, "someone-else", config, start)).allowed).toBe(
      true,
    );
  });

  it("honours a different DAILY_PROMPTS_PER_IP", async () => {
    await addSessions(ip, [ago(1000), ago(2000)]);
    const decision = await checkLimits(
      db,
      ip,
      { ...config, dailyPrompts: 2 },
      start,
    );
    expect(decision.allowed).toBe(false);
    expect(!decision.allowed && decision.message).toContain(
      "today's 2 prompts",
    );
  });
});

describe("burst limit", () => {
  const ip = "ip-b";
  const call = { startsSession: false, now };

  it("blocks the call after LLM_CALLS_PER_MINUTE calls in a minute", async () => {
    await addCalls(
      ip,
      Array.from({ length: 10 }, (_, i) => ({ at: ago(5000 + i * 1000) })),
    );
    const decision = await checkLimits(db, ip, config, call);
    expect(decision.allowed).toBe(false);
    if (decision.allowed) return;
    expect(decision.reason).toBe("burst");
    // The oldest of the 10 calls was 14 seconds ago, so it leaves in 46.
    expect(decision.retryAfterSeconds).toBe(46);
    expect(decision.message).toBe(
      "You're going a little fast. Try again in 46 seconds.",
    );
  });

  it("allows 9 calls in a minute", async () => {
    await addCalls(
      ip,
      Array.from({ length: 9 }, (_, i) => ({ at: ago(1000 * (i + 1)) })),
    );
    expect((await checkLimits(db, ip, config, call)).allowed).toBe(true);
  });

  it("counts failed calls too, because they still cost provider capacity", async () => {
    await addCalls(
      ip,
      Array.from({ length: 10 }, (_, i) => ({
        status: "error",
        at: ago(1000 * (i + 1)),
      })),
    );
    expect((await checkLimits(db, ip, config, call)).allowed).toBe(false);
  });

  it("ignores calls older than a minute", async () => {
    await addCalls(
      ip,
      Array.from({ length: 12 }, (_, i) => ({
        at: ago(MINUTE_MS + 1000 + i * 100),
      })),
    );
    expect((await checkLimits(db, ip, config, call)).allowed).toBe(true);
  });

  it("is checked on new sessions too, after the daily limit", async () => {
    await addCalls(
      ip,
      Array.from({ length: 10 }, (_, i) => ({ at: ago(1000 * (i + 1)) })),
    );
    const decision = await checkLimits(db, ip, config, {
      startsSession: true,
      now,
    });
    expect(!decision.allowed && decision.reason).toBe("burst");
  });
});

describe("insertLlmCall", () => {
  it("records a call with the columns it should and nothing else", async () => {
    await insertLlmCall(db, {
      ipHash: "ip-c",
      purpose: "generate",
      provider: "gemini",
      model: "gemini-3.6-flash",
      tokensIn: 120,
      tokensOut: 340,
      latencyMs: 812,
      status: "ok",
      errorCode: undefined,
      usedFallback: true,
    });

    const [row] = await db
      .select()
      .from(llmCalls)
      .where(eq(llmCalls.ipHash, "ip-c"));
    expect(row).toMatchObject({
      purpose: "generate",
      provider: "gemini",
      model: "gemini-3.6-flash",
      tokensIn: 120,
      tokensOut: 340,
      latencyMs: 812,
      status: "ok",
      errorCode: null,
      usedFallback: true,
    });
    expect(Object.keys(row).sort()).toEqual(
      [
        "createdAt",
        "errorCode",
        "id",
        "ipHash",
        "latencyMs",
        "model",
        "provider",
        "purpose",
        "status",
        "tokensIn",
        "tokensOut",
        "usedFallback",
      ].sort(),
    );
  });
});

describe("guardRequest", () => {
  const env = parseServerEnv({
    NODE_ENV: "development",
    LLM_MOCK: "1",
    DAILY_PROMPTS_PER_IP: "2",
    LLM_CALLS_PER_MINUTE: "10",
    IP_HASH_SALT: "0123456789abcdef0123456789abcdef",
  });
  const request = new Request("http://localhost/api/x", {
    headers: { "x-forwarded-for": "198.51.100.9" },
  });
  const ipHash = hashIp("198.51.100.9", env.IP_HASH_SALT!);

  it("lets a visitor under the limit through and returns the ip hash", async () => {
    const result = await guardRequest(
      request,
      { db, env },
      { startsSession: true },
    );
    expect(result).toEqual({ ok: true, ipHash, ip: "198.51.100.9" });
    expect(ipHash).not.toContain("198");
  });

  it("answers 429 with Retry-After and a plain message over the limit", async () => {
    await addSessions(ipHash, [
      new Date(Date.now() - 60_000),
      new Date(Date.now() - 30_000),
    ]);

    const result = await guardRequest(
      request,
      { db, env },
      { startsSession: true },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(429);
    const retryAfter = Number(result.response.headers.get("Retry-After"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(DAY_MS / 1000);
    const body = await result.response.json();
    expect(body.error).toMatchObject({
      code: "rate_limited",
      reason: "daily",
      retryAfterSeconds: retryAfter,
    });
    expect(body.error.message).toMatch(
      /^You've used today's 2 prompts\. Come back in /,
    );
  });

  it("stores only the hash, never the raw IP", async () => {
    await guardRequest(request, { db, env }, { startsSession: false });
    await insertLlmCall(db, {
      ipHash,
      purpose: "clarify",
      provider: "groq",
      model: "m",
      tokensIn: 0,
      tokensOut: 0,
      latencyMs: 1,
      status: "ok",
      errorCode: undefined,
      usedFallback: false,
    });
    const rows = await db.select().from(llmCalls);
    expect(JSON.stringify(rows)).not.toContain("198.51.100.9");
  });

  it("uses a development salt when none is set outside a real deployment", async () => {
    const noSalt = parseServerEnv({ NODE_ENV: "development", LLM_MOCK: "1" });
    const result = await guardRequest(
      request,
      { db, env: noSalt },
      { startsSession: false },
    );
    expect(result.ok).toBe(true);
  });

  it("refuses to run without IP_HASH_SALT in a real deployment", async () => {
    const mock = parseServerEnv({ NODE_ENV: "development", LLM_MOCK: "1" });
    await expect(
      guardRequest(
        request,
        { db, env: { ...mock, NODE_ENV: "production", LLM_MOCK: false } },
        { startsSession: false },
      ),
    ).rejects.toThrow("IP_HASH_SALT");
  });
});
