import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { POST as createSessionRoute } from "@/app/api/sessions/route";
import { POST as generateRoute } from "@/app/api/sessions/[id]/generate/route";
import { POST as skipRoute } from "@/app/api/sessions/[id]/skip/route";
import { POST as targetRoute } from "@/app/api/sessions/[id]/target/route";
import { POST as shareRoute } from "@/app/api/share/route";
import { DELETE as unshareRoute } from "@/app/api/share/[slug]/route";
import { getDb, resetDbForTests } from "@/db/client";
import { sharedPrompts } from "@/db/schema";
import { resetServerEnvCache } from "@/env";
import {
  DELETE_TOKEN_HEADER,
  getSharedPrompt,
  SHARES_PER_HOUR,
} from "@/lib/share/share";
import type { SessionView } from "@/lib/session/schemas";

/**
 * Integration tests for share links: create, read, stop sharing. Mock mode, the
 * real routes, an in-process Postgres.
 */

const ENV_KEYS = [
  "LLM_MOCK",
  "DATABASE_URL",
  "DAILY_PROMPTS_PER_IP",
  "LLM_CALLS_PER_MINUTE",
] as const;
const saved: Record<string, string | undefined> = {};

const setEnv = () => {
  Object.assign(process.env, {
    LLM_MOCK: "1",
    DATABASE_URL: "",
    DAILY_PROMPTS_PER_IP: "100000",
    LLM_CALLS_PER_MINUTE: "100000",
  });
  resetServerEnvCache();
};

beforeAll(async () => {
  for (const key of ENV_KEYS) saved[key] = process.env[key];
  resetDbForTests();
  setEnv();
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

beforeEach(setEnv);
vi.setConfig({ testTimeout: 30_000 });

let nextIp = 1;
const freshIp = () => `198.19.0.${nextIp++}`;

function post(path: string, body: unknown, ip: string, token?: string) {
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
      ...(token ? { "x-session-token": token } : {}),
    },
    body: JSON.stringify(body),
  });
}

interface Forged {
  id: string;
  token: string;
  ip: string;
}

/** A session that has generated its first prompt. */
async function forged(): Promise<Forged> {
  const ip = freshIp();
  const created = await createSessionRoute(
    post(
      "/api/sessions",
      { input: "Build a REST API for a library system" },
      ip,
    ),
  );
  const { session, token } = (await created.json()) as {
    session: SessionView;
    token: string;
  };
  const params = { params: Promise.resolve({ id: session.id }) };
  const base = `/api/sessions/${session.id}`;
  await skipRoute(post(`${base}/skip`, {}, ip, token), params);
  await targetRoute(
    post(`${base}/target`, { target: "claude" }, ip, token),
    params,
  );
  const generated = await generateRoute(
    post(`${base}/generate`, {}, ip, token),
    params,
  );
  await generated.text(); // let the stream finish so version 1 is saved
  return { id: session.id, token, ip };
}

const share = (s: Forged, version = 1, token: string | undefined = s.token) =>
  shareRoute(post("/api/share", { sessionId: s.id, version }, s.ip, token));

const unshare = (slug: string, deleteToken?: string) =>
  unshareRoute(
    new Request(`http://localhost:3000/api/share/${slug}`, {
      method: "DELETE",
      headers: deleteToken ? { [DELETE_TOKEN_HEADER]: deleteToken } : {},
    }),
    { params: Promise.resolve({ slug }) },
  );

describe("share links", () => {
  it("creates a link, serves it, and removes it with the right token", async () => {
    const s = await forged();
    const created = await share(s);
    expect(created.status).toBe(201);
    const { slug, deleteToken } = (await created.json()) as {
      slug: string;
      deleteToken: string;
    };
    expect(slug).toMatch(/^[A-Za-z0-9_-]{16,64}$/);

    const db = await getDb();
    const found = await getSharedPrompt(db, slug);
    expect(found).toMatchObject({ target: "claude" });
    expect(found?.content.length).toBeGreaterThan(50);
    expect(found?.title.length).toBeGreaterThan(0);

    // Only a hash of the delete token is stored.
    const [row] = await db
      .select()
      .from(sharedPrompts)
      .where(eq(sharedPrompts.slug, slug));
    expect(row?.deleteTokenHash).toBeTruthy();
    expect(row?.deleteTokenHash).not.toContain(deleteToken);

    const removed = await unshare(slug, deleteToken);
    expect(removed.status).toBe(200);
    expect(await getSharedPrompt(db, slug)).toBeNull();

    // Straight away it is gone, and a second delete says so.
    expect((await unshare(slug, deleteToken)).status).toBe(404);
  });

  it("keeps the link when the delete token is wrong or missing", async () => {
    const s = await forged();
    const { slug, deleteToken } = (await (await share(s)).json()) as {
      slug: string;
      deleteToken: string;
    };

    expect((await unshare(slug, "pfd_not-the-right-token-at-all")).status).toBe(
      403,
    );
    expect((await unshare(slug)).status).toBe(403);
    expect((await unshare(slug, deleteToken.slice(0, -1) + "x")).status).toBe(
      403,
    );

    const db = await getDb();
    expect(await getSharedPrompt(db, slug)).not.toBeNull();
  });

  it("only shares a prompt the caller's own session produced", async () => {
    const s = await forged();
    expect((await share(s, 1, "a-token-that-is-not-theirs")).status).toBe(404);
    expect((await share(s, 1, "")).status).toBe(404);
    // No such version.
    expect((await share(s, 9)).status).toBe(409);
  });

  it("rejects bad input", async () => {
    const s = await forged();
    const response = await shareRoute(
      post("/api/share", { sessionId: "nope", version: 0 }, s.ip, s.token),
    );
    expect(response.status).toBe(400);
  });

  it("limits how many links one IP can create per hour", async () => {
    const s = await forged();
    for (let i = 0; i < SHARES_PER_HOUR; i++) {
      expect((await share(s)).status).toBe(201);
    }
    const blocked = await share(s);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
