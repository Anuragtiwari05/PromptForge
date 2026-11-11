import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // Slow CI machines need a little more than the 5 s default.
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  // Test the production build. CI builds in an earlier step; locally we build first.
  webServer: {
    command: isCI
      ? `pnpm start --port ${PORT}`
      : `pnpm build && pnpm start --port ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !isCI,
    timeout: 240_000,
    env: {
      // Fake AI answers, an in-memory database (empty DATABASE_URL), and limits
      // high enough that many tests can share one IP.
      LLM_MOCK: "1",
      DATABASE_URL: "",
      DAILY_PROMPTS_PER_IP: "100000",
      LLM_CALLS_PER_MINUTE: "100000",
      // Lets the cron test call the cleanup route with a known secret.
      CRON_SECRET: "e2e-cron-secret-0123456789",
    },
  },
});
