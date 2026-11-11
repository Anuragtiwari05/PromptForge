/**
 * Runs once when the server starts. Validating here makes a bad environment
 * fail fast with a message naming the variable, instead of failing on the
 * first request.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { getServerEnv } = await import("./env");
  const env = getServerEnv();

  // Without DATABASE_URL the app uses a temporary in-memory database (mock mode,
  // local development, CI). Starting it takes a few seconds, so do it now and
  // not during a visitor's first request. With Neon this only builds the client.
  const { getDb } = await import("./db/client");
  getDb().catch((error: unknown) => {
    console.error(
      JSON.stringify({
        event: "database_warmup_failed",
        reason: error instanceof Error ? error.message : "unknown",
        mock: env.LLM_MOCK,
      }),
    );
  });
}
