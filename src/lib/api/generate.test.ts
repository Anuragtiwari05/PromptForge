import { count, eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { POST as createRoute } from "@/app/api/sessions/route";
import { GET as getRoute } from "@/app/api/sessions/[id]/route";
import { POST as generateRoute } from "@/app/api/sessions/[id]/generate/route";
import { POST as refineRoute } from "@/app/api/sessions/[id]/refine/route";
import { POST as reforgeRoute } from "@/app/api/sessions/[id]/reforge/route";
import { POST as scoreRoute } from "@/app/api/sessions/[id]/score/route";
import { POST as skipRoute } from "@/app/api/sessions/[id]/skip/route";
import { POST as targetRoute } from "@/app/api/sessions/[id]/target/route";
import { getDb, resetDbForTests } from "@/db/client";
import { llmCalls, sessions } from "@/db/schema";
import { resetServerEnvCache } from "@/env";
import type { Pet, StreamEvent } from "@/lib/forge/schemas";
import type { SessionView } from "@/lib/session/schemas";

/**
 * Integration tests for generate, refine, rebuild from an edited PET and
 * re-forge. Mock mode, the real routes, an in-process Postgres.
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

// Each test builds a session and runs several streams.
vi.setConfig({ testTimeout: 30_000 });

let nextIp = 1;
const freshIp = () => `198.18.0.${nextIp++}`;

type Route = (
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) => Promise<Response>;

function req(
  method: string,
  path: string,
  body: unknown,
  token: string,
  ip: string,
  signal?: AbortSignal,
) {
  return new Request(`http://localhost:3000${path}`, {
    method,
    signal,
    headers: {
      "content-type": "application/json",
      "x-session-token": token,
      "x-forwarded-for": ip,
    },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
}

interface Ready {
  id: string;
  token: string;
  ip: string;
}

/** A session that has reached the ready summary with the given tool. */
async function ready(
  idea = "Build a REST API for a library system",
  target = "claude",
): Promise<Ready> {
  const ip = freshIp();
  const created = await createRoute(
    new Request("http://localhost:3000/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ input: idea }),
    }),
  );
  const { session, token } = (await created.json()) as {
    session: SessionView;
    token: string;
  };
  const p = { params: Promise.resolve({ id: session.id }) };
  await skipRoute(
    req("POST", `/api/sessions/${session.id}/skip`, {}, token, ip),
    p,
  );
  await targetRoute(
    req("POST", `/api/sessions/${session.id}/target`, { target }, token, ip),
    p,
  );
  return { id: session.id, token, ip };
}

const call = (
  route: Route,
  s: Ready,
  path: string,
  body: unknown = {},
  signal?: AbortSignal,
) =>
  route(
    req("POST", `/api/sessions/${s.id}/${path}`, body, s.token, s.ip, signal),
    {
      params: Promise.resolve({ id: s.id }),
    },
  );

async function readEvents(response: Response): Promise<StreamEvent[]> {
  expect(response.headers.get("content-type")).toContain(
    "application/x-ndjson",
  );
  const text = await response.text();
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as StreamEvent);
}

const session = async (s: Ready) =>
  (
    (await (
      await getRoute(
        req("GET", `/api/sessions/${s.id}`, undefined, s.token, s.ip),
        { params: Promise.resolve({ id: s.id }) },
      )
    ).json()) as { session: SessionView }
  ).session;

const types = (events: StreamEvent[]) => events.map((e) => e.type);
const version = (events: StreamEvent[]) =>
  events.find((e) => e.type === "version") as Extract<
    StreamEvent,
    { type: "version" }
  >;
const scoreEvent = (events: StreamEvent[]) =>
  events.find((e) => e.type === "score") as Extract<
    StreamEvent,
    { type: "score" }
  >;

async function callsByPurpose() {
  const db = await getDb();
  const rows = await db
    .select({ purpose: llmCalls.purpose, n: count() })
    .from(llmCalls)
    .groupBy(llmCalls.purpose);
  return Object.fromEntries(rows.map((r) => [r.purpose, r.n]));
}

describe("generate", () => {
  it("builds the PET, streams the prompt, saves version 1 and scores it", async () => {
    const s = await ready();
    const response = await call(generateRoute, s, "generate");
    expect(response.status).toBe(200);
    const events = await readEvents(response);

    // The order the browser relies on.
    const order = types(events);
    expect(order[0]).toBe("stage");
    expect(order.indexOf("pet")).toBeLessThan(order.indexOf("text"));
    expect(order.indexOf("text")).toBeLessThan(order.indexOf("version"));
    expect(order.indexOf("version")).toBeLessThan(order.indexOf("score"));
    expect(order.at(-1)).toBe("done");
    expect(
      events
        .filter((e) => e.type === "stage")
        .map((e) => (e as { stage: string }).stage),
    ).toEqual(["pet", "prompt", "score"]);

    const streamed = events
      .filter((e) => e.type === "text")
      .map((e) => (e as { delta: string }).delta)
      .join("");
    const v = version(events).version;
    expect(v).toMatchObject({
      number: 1,
      target: "claude",
      source: "generated",
      score: null,
    });
    expect(v.content).toBe(streamed.trim());
    expect(v.content).toContain("<persona>");
    expect(v.checks.every((c) => c.passed)).toBe(true);

    // The score is calculated in code from the judge's eight criteria.
    const score = scoreEvent(events);
    expect(score.version).toBe(1);
    expect(score.score.overall).toBe(67);
    expect(score.score.criteria).toHaveLength(8);
    expect(score.score.suggestions).toHaveLength(3);

    // Everything is saved in the session.
    const after = await session(s);
    expect(after.status).toBe("generated");
    expect(after.pet?.persona.role).toBe("Senior full-stack engineer");
    expect(after.versions).toHaveLength(1);
    expect(after.versions[0].score?.overall).toBe(67);
    expect(after.versions[0].content).toBe(v.content);
  });

  it("makes three AI calls (PET, prompt, judge) and records them without any content", async () => {
    const db = await getDb();
    await db.delete(llmCalls);
    const s = await ready();
    await db.delete(llmCalls);
    await readEvents(await call(generateRoute, s, "generate"));
    expect(await callsByPurpose()).toEqual({ generate: 2, judge: 1 });
    const rows = await db.select().from(llmCalls);
    expect(JSON.stringify(rows)).not.toContain("Persona");
    expect(rows.every((r) => r.status === "ok")).toBe(true);
  });

  it("shows a prompt that fails the hard checks clearly", async () => {
    const s = await ready("This idea fails-hard-check on purpose");
    const events = await readEvents(await call(generateRoute, s, "generate"));
    const failed = version(events)
      .version.checks.filter((c) => !c.passed)
      .map((c) => c.id);
    expect(failed).toEqual(["words", "placeholders", "structure"]);
    expect(
      version(events).version.checks.find((c) => c.id === "placeholders")
        ?.detail,
    ).toContain("[insert your stack here]");
  });

  it("refuses a second generate, a bad token and a session that is not ready", async () => {
    const s = await ready();
    await readEvents(await call(generateRoute, s, "generate"));
    expect((await call(generateRoute, s, "generate")).status).toBe(409);
    expect(
      (await call(generateRoute, { ...s, token: "pf_wrong" }, "generate"))
        .status,
    ).toBe(404);

    const notReady = await (async () => {
      const ip = freshIp();
      const created = await createRoute(
        new Request("http://localhost:3000/api/sessions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": ip,
          },
          body: JSON.stringify({
            input: "Build a REST API for a library system",
          }),
        }),
      );
      const body = (await created.json()) as {
        session: SessionView;
        token: string;
      };
      return { id: body.session.id, token: body.token, ip };
    })();
    expect((await call(generateRoute, notReady, "generate")).status).toBe(409);
  });

  it("stopping mid-stream saves nothing and the session can be forged again", async () => {
    const s = await ready();
    const controller = new AbortController();
    const response = await call(
      generateRoute,
      s,
      "generate",
      {},
      controller.signal,
    );
    const reader = response.body!.getReader();
    let seenText = false;
    const decoder = new TextDecoder();
    while (!seenText) {
      const { value, done } = await reader.read();
      if (done) break;
      if (decoder.decode(value).includes('"type":"text"')) seenText = true;
    }
    expect(seenText).toBe(true);
    controller.abort();
    while (!(await reader.read()).done) {
      // drain until the server closes the stream
    }

    const after = await session(s);
    expect(after.status).toBe("ready");
    expect(after.versions).toHaveLength(0);

    const again = await readEvents(await call(generateRoute, s, "generate"));
    expect(version(again).version.number).toBe(1);
  });
});

describe("refine", () => {
  it("applies an instruction as version 2 and re-scores it", async () => {
    const s = await ready();
    await readEvents(await call(generateRoute, s, "generate"));

    const events = await readEvents(
      await call(refineRoute, s, "refine", {
        instruction: "Add testing requirements",
      }),
    );
    const v = version(events).version;
    expect(v).toMatchObject({
      number: 2,
      source: "refined",
      instruction: "Add testing requirements",
      target: "claude",
    });
    expect(v.content).toContain("Additionally, cover testing");
    // A refine never rebuilds the breakdown: no PET stage, only prompt and score.
    expect(
      events
        .filter((e) => e.type === "stage")
        .map((e) => (e as { stage: string }).stage),
    ).toEqual(["prompt", "score"]);
    expect(scoreEvent(events).score.overall).toBeGreaterThan(67);

    const after = await session(s);
    expect(after.versions.map((x) => x.number)).toEqual([1, 2]);
    expect(after.versions[1].score?.overall).toBe(80);
    expect(after.versions[0].content).not.toBe(after.versions[1].content);
  });

  it("rebuilds from an edited PET with no new questions and no new PET call", async () => {
    const s = await ready();
    await readEvents(await call(generateRoute, s, "generate"));
    const before = (await session(s)).pet as Pet;
    const db = await getDb();
    await db.delete(llmCalls);

    const edited: Pet = {
      ...before,
      persona: { ...before.persona, role: "Staff site reliability engineer" },
    };
    const events = await readEvents(
      await call(refineRoute, s, "refine", { pet: edited }),
    );

    expect(version(events).version).toMatchObject({
      number: 2,
      source: "edited",
    });
    // The PET was not rebuilt by the AI: only the prompt stream and the judge ran.
    expect(await callsByPurpose()).toEqual({ generate: 1, judge: 1 });
    const after = await session(s);
    expect(after.pet?.persona.role).toBe("Staff site reliability engineer");
  });

  it("refuses refining before a prompt exists, and bad requests", async () => {
    const s = await ready();
    expect(
      (await call(refineRoute, s, "refine", { instruction: "Shorter" })).status,
    ).toBe(409);
    await readEvents(await call(generateRoute, s, "generate"));
    expect((await call(refineRoute, s, "refine", {})).status).toBe(400);
    expect(
      (await call(refineRoute, s, "refine", { instruction: "x".repeat(501) }))
        .status,
    ).toBe(400);
    expect(
      (await call(refineRoute, s, "refine", { instruction: "a", pet: {} }))
        .status,
    ).toBe(400);
    expect(
      (
        await call(refineRoute, s, "refine", {
          instruction: "Shorter",
          baseVersion: 9,
        })
      ).status,
    ).toBe(409);
  });
});

describe("re-forge", () => {
  it("rebuilds the same PET for another tool with no questions, then re-scores", async () => {
    const s = await ready();
    await readEvents(await call(generateRoute, s, "generate"));
    const db = await getDb();
    await db.delete(llmCalls);

    const events = await readEvents(
      await call(reforgeRoute, s, "reforge", { target: "chatgpt" }),
    );
    const v = version(events).version;
    expect(v).toMatchObject({
      number: 2,
      target: "chatgpt",
      source: "reforged",
    });
    expect(v.content).toContain("## Persona");
    expect(v.checks.every((c) => c.passed)).toBe(true);
    expect(scoreEvent(events).version).toBe(2);
    expect(await callsByPurpose()).toEqual({ generate: 1, judge: 1 });

    const after = await session(s);
    expect(after.target).toBe("chatgpt");
    expect(after.versions.map((x) => x.target)).toEqual(["claude", "chatgpt"]);
    expect(after.status).toBe("generated");
  });

  it("works for all six tools and each prompt passes its own checks", async () => {
    const s = await ready();
    await readEvents(await call(generateRoute, s, "generate"));
    for (const target of [
      "claude_code",
      "cursor",
      "github_copilot",
      "generic",
      "chatgpt",
    ]) {
      const events = await readEvents(
        await call(reforgeRoute, s, "reforge", { target }),
      );
      const failed = version(events).version.checks.filter((c) => !c.passed);
      expect(failed, target).toEqual([]);
    }
    expect((await session(s)).versions).toHaveLength(6);
  });

  it("rejects an unknown tool", async () => {
    const s = await ready();
    await readEvents(await call(generateRoute, s, "generate"));
    expect(
      (await call(reforgeRoute, s, "reforge", { target: "emacs" })).status,
    ).toBe(400);
  });
});

describe("score again", () => {
  it("scores a saved version whose score is missing", async () => {
    const s = await ready();
    await readEvents(await call(generateRoute, s, "generate"));
    const db = await getDb();
    const [row] = await db.select().from(sessions).where(eq(sessions.id, s.id));
    const versions = (row.versions as Array<Record<string, unknown>>).map(
      (v) => ({ ...v, score: null }),
    );
    await db.update(sessions).set({ versions }).where(eq(sessions.id, s.id));
    expect((await session(s)).versions[0].score).toBeNull();

    const response = await call(scoreRoute, s, "score", { version: 1 });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { session: SessionView };
    expect(body.session.versions[0].score?.overall).toBe(67);
    expect((await call(scoreRoute, s, "score", { version: 9 })).status).toBe(
      409,
    );
  });
});
