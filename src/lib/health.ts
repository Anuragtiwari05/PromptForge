import type { ServerEnv } from "@/env";

export interface ServiceStatus {
  groq: boolean;
  gemini: boolean;
  database: boolean;
  turnstile: boolean;
}

/**
 * Whether each service group has everything it needs. Returns booleans only,
 * so no secret value can leak through the health endpoint.
 */
export function getServiceStatus(env: ServerEnv): ServiceStatus {
  return {
    groq: Boolean(
      env.GROQ_API_KEY && env.GROQ_MODEL_FAST && env.GROQ_MODEL_QUALITY,
    ),
    gemini: Boolean(
      env.GEMINI_API_KEY && env.GEMINI_MODEL && env.GEMINI_MODEL_JUDGE,
    ),
    database: Boolean(env.DATABASE_URL),
    turnstile: Boolean(
      env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY,
    ),
  };
}
