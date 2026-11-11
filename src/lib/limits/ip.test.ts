import { describe, expect, it } from "vitest";
import { getClientIp, hashIp } from "@/lib/limits/ip";

describe("hashIp", () => {
  const salt = "0123456789abcdef0123456789abcdef";

  it("is a deterministic sha256 hex digest", () => {
    const hash = hashIp("203.0.113.7", salt);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIp("203.0.113.7", salt)).toBe(hash);
  });

  it("never contains the raw IP", () => {
    expect(hashIp("203.0.113.7", salt)).not.toContain("203");
  });

  it("differs per IP and per salt", () => {
    expect(hashIp("203.0.113.7", salt)).not.toBe(hashIp("203.0.113.8", salt));
    expect(hashIp("203.0.113.7", salt)).not.toBe(
      hashIp("203.0.113.7", "another-salt-value-123"),
    );
  });

  it("is sha256 of the salt, a colon and the IP", () => {
    // Reference value computed independently: sha256("salt:1.2.3.4") in hex.
    expect(hashIp("1.2.3.4", "salt")).toBe(
      "e3bfd73291389fce7a7b5e2c952e3f25b45f2395d89279f93e7c38629e62d124",
    );
  });
});

describe("getClientIp", () => {
  it("prefers the platform header over forwarded headers", () => {
    const headers = new Headers({
      "x-vercel-forwarded-for": "198.51.100.1",
      "x-real-ip": "198.51.100.2",
      "x-forwarded-for": "198.51.100.3, 10.0.0.1",
    });
    expect(getClientIp(headers)).toBe("198.51.100.1");
  });

  it("falls back to x-real-ip, then the first x-forwarded-for entry", () => {
    expect(getClientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe(
      "198.51.100.2",
    );
    expect(
      getClientIp(
        new Headers({ "x-forwarded-for": " 198.51.100.3 , 10.0.0.1" }),
      ),
    ).toBe("198.51.100.3");
  });

  it("uses one shared bucket when there is no header", () => {
    expect(getClientIp(new Headers())).toBe("unknown");
  });
});
