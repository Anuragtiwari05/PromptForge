import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  generateSessionToken,
  hashToken,
  SESSION_TOKEN_HEADER,
  tokenMatches,
} from "@/lib/session/token";

describe("session tokens", () => {
  it("makes long, unique, url-safe tokens", () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^pf_[A-Za-z0-9_-]{43}$/);
  });

  it("hashes to a sha256 hex digest that does not contain the token", () => {
    const token = generateSessionToken();
    const hash = hashToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(hash).not.toContain(token);
  });

  it("matches only the right token", () => {
    const token = generateSessionToken();
    const hash = hashToken(token);
    expect(tokenMatches(token, hash)).toBe(true);
    expect(tokenMatches(generateSessionToken(), hash)).toBe(false);
    expect(tokenMatches(token + "x", hash)).toBe(false);
  });

  it("rejects a missing, empty or malformed stored hash without throwing", () => {
    expect(tokenMatches(null, "abcd")).toBe(false);
    expect(tokenMatches(undefined, "abcd")).toBe(false);
    expect(tokenMatches("", "abcd")).toBe(false);
    expect(tokenMatches("pf_x", "not-hex")).toBe(false);
  });

  it("uses one header name", () => {
    expect(SESSION_TOKEN_HEADER).toBe("x-session-token");
  });
});
