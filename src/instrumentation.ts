/**
 * Runs once when the server starts. Validating here makes a bad environment
 * fail fast with a message naming the variable, instead of failing on the
 * first request.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getServerEnv } = await import("./env");
    getServerEnv();
  }
}
