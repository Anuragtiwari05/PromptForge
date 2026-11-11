import { z } from "zod";
import type { ServerEnv } from "@/env";

/**
 * Server-side Cloudflare Turnstile verification.
 * Docs: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
 */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Cloudflare's official test secret: it always passes. Used only outside a real
 * deployment, so local development works without a Turnstile account. Real
 * deployments require a real secret (see src/env.ts).
 * https://developers.cloudflare.com/turnstile/troubleshooting/testing/
 */
export const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";

const responseSchema = z.object({
  success: z.boolean(),
  "error-codes": z.array(z.string()).default([]),
});

export interface TurnstileResult {
  success: boolean;
  errorCodes: string[];
}

/** The secret to verify with. Fails loudly if a real deployment has none. */
export function resolveTurnstileSecret(env: ServerEnv): string {
  if (env.TURNSTILE_SECRET_KEY) return env.TURNSTILE_SECRET_KEY;
  if (env.NODE_ENV === "production" && !env.LLM_MOCK) {
    throw new Error(
      "TURNSTILE_SECRET_KEY is not set. Create a Turnstile widget in the Cloudflare dashboard and add its secret key.",
    );
  }
  return TURNSTILE_TEST_SECRET;
}

/**
 * Verify the token for a request, using the configured (or test) secret. In
 * mock mode (LLM_MOCK=1) no real AI is used and the app can never be a real
 * deployment, so the check is skipped and CI needs no Cloudflare access.
 */
export async function verifyRequestTurnstile(
  env: ServerEnv,
  token: string | undefined,
  ip: string,
  fetchImpl?: typeof fetch,
): Promise<TurnstileResult> {
  if (env.LLM_MOCK) return { success: true, errorCodes: [] };
  return verifyTurnstile(token, {
    secret: resolveTurnstileSecret(env),
    ip,
    fetchImpl,
  });
}

/**
 * Check a token from the Turnstile widget. Fails closed: any problem talking
 * to Cloudflare counts as a failed check.
 */
export async function verifyTurnstile(
  token: string | undefined,
  options: {
    secret: string;
    ip?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<TurnstileResult> {
  if (!token || token.length > 2048) {
    return { success: false, errorCodes: ["missing-input-response"] };
  }

  const body = new URLSearchParams({ secret: options.secret, response: token });
  if (options.ip && options.ip !== "unknown") body.set("remoteip", options.ip);

  try {
    const response = await (options.fetchImpl ?? fetch)(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
    });
    if (!response.ok) return { success: false, errorCodes: ["internal-error"] };

    const parsed = responseSchema.safeParse(await response.json());
    if (!parsed.success)
      return { success: false, errorCodes: ["internal-error"] };
    return {
      success: parsed.data.success,
      errorCodes: parsed.data["error-codes"],
    };
  } catch {
    return { success: false, errorCodes: ["internal-error"] };
  }
}
