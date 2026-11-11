import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseServerEnv } from "@/env";
import {
  apiError,
  isSameOrigin,
  MAX_BODY_BYTES,
  readJson,
} from "@/lib/api/http";

const schema = z.object({ name: z.string().min(2, "Name is too short.") });
const env = parseServerEnv({
  NODE_ENV: "development",
  LLM_MOCK: "1",
  APP_URL: "https://promptforge.example",
});

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request("https://promptforge.example/api/x", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", ...headers },
  });

describe("apiError", () => {
  it("uses one error shape and never caches", async () => {
    const response = apiError(409, "invalid_transition", "Nope.", {
      headers: { "X-Extra": "1" },
    });
    expect(response.status).toBe(409);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Extra")).toBe("1");
    expect(await response.json()).toEqual({
      error: { code: "invalid_transition", message: "Nope." },
    });
  });
});

describe("readJson", () => {
  it("returns validated data", async () => {
    const result = await readJson(post('{"name":"Asha"}'), schema);
    expect(result).toEqual({ ok: true, data: { name: "Asha" } });
  });

  it("explains a validation problem and where it is", async () => {
    const result = await readJson(post('{"name":"A"}'), schema);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(400);
    const body = await result.response.json();
    expect(body.error.code).toBe("invalid_request");
    expect(body.error.message).toBe("Name is too short. (name)");
  });

  it("rejects malformed JSON", async () => {
    const result = await readJson(post("{not json"), schema);
    expect(!result.ok && result.response.status).toBe(400);
  });

  it("rejects an oversized body by its declared length, before reading it", async () => {
    const result = await readJson(
      post("{}", { "content-length": String(MAX_BODY_BYTES + 1) }),
      schema,
    );
    expect(!result.ok && result.response.status).toBe(413);
  });

  it("rejects an oversized body even when no length is declared", async () => {
    const big = JSON.stringify({ name: "x".repeat(MAX_BODY_BYTES) });
    const result = await readJson(post(big), schema);
    expect(!result.ok && result.response.status).toBe(413);
  });

  it("counts bytes, not characters, so multi-byte text cannot sneak past", async () => {
    const big = JSON.stringify({ name: "अ".repeat(MAX_BODY_BYTES / 2) });
    const result = await readJson(post(big), schema);
    expect(!result.ok && result.response.status).toBe(413);
  });

  it("treats an empty body as an empty object", async () => {
    const result = await readJson(post(""), z.object({}));
    expect(result.ok).toBe(true);
  });
});

describe("isSameOrigin", () => {
  it("allows the site's own origin and APP_URL", () => {
    expect(
      isSameOrigin(post("{}", { origin: "https://promptforge.example" }), env),
    ).toBe(true);
  });

  it("refuses another website", () => {
    expect(
      isSameOrigin(post("{}", { origin: "https://evil.example" }), env),
    ).toBe(false);
  });

  it("refuses a look-alike host", () => {
    expect(
      isSameOrigin(
        post("{}", { origin: "https://promptforge.example.evil.com" }),
        env,
      ),
    ).toBe(false);
  });

  it("allows requests with no Origin (they cannot be driven by another site)", () => {
    expect(isSameOrigin(post("{}"), env)).toBe(true);
  });

  it("follows the forwarded host behind a proxy", () => {
    const request = new Request("http://internal:3000/api/x", {
      method: "POST",
      headers: {
        origin: "https://app.example.org",
        "x-forwarded-host": "app.example.org",
        "x-forwarded-proto": "https",
      },
    });
    expect(isSameOrigin(request, env)).toBe(true);
  });
});
