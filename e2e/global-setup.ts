/**
 * Runs once before the tests. Creates one throwaway session so the server's
 * in-memory database is fully started before the first test, which keeps the
 * first parallel tests from waiting on it.
 */
export default async function globalSetup(): Promise<void> {
  const base = "http://localhost:3100";
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch(`${base}/api/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: "warm up the database" }),
      });
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("The test server never answered a session request.");
}
