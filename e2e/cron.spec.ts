import { expect, test } from "./fixtures";

// Must match CRON_SECRET in playwright.config.ts.
const SECRET = "e2e-cron-secret-0123456789";

test("the cleanup job refuses requests without the cron secret", async ({
  request,
}) => {
  expect((await request.get("/api/cron/cleanup")).status()).toBe(401);
  expect(
    (
      await request.get("/api/cron/cleanup", {
        headers: { authorization: "Bearer not-the-secret" },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await request.get("/api/cron/cleanup", {
        headers: { authorization: SECRET },
      })
    ).status(),
  ).toBe(401);
});

test("the cleanup job runs with the right secret", async ({ request }) => {
  const response = await request.get("/api/cron/cleanup", {
    headers: { authorization: `Bearer ${SECRET}` },
  });
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ ok: true });
});

test("every response carries the security headers", async ({ request }) => {
  const response = await request.get("/");
  const headers = response.headers();
  expect(headers["content-security-policy"]).toContain(
    "https://challenges.cloudflare.com",
  );
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(headers["strict-transport-security"]).toContain("max-age=");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("microphone=(self)");
});
