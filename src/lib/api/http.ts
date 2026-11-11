import type { ZodType } from "zod";
import type { ServerEnv } from "@/env";

/**
 * Shared plumbing for route handlers: one error format, same-origin checks and
 * safe JSON reading. Every error body is { error: { code, message, ... } } so
 * the browser can show the message as is.
 */

export type ApiErrorCode =
  | "invalid_request"
  | "payload_too_large"
  | "forbidden_origin"
  | "forbidden"
  | "unauthorized"
  | "turnstile_failed"
  | "not_found"
  | "invalid_transition"
  | "rate_limited"
  | "ai_unavailable"
  | "server_error";

export function apiError(
  status: number,
  code: ApiErrorCode,
  message: string,
  extra: {
    retryAfterSeconds?: number;
    reason?: string;
    retryable?: boolean;
    headers?: Record<string, string>;
  } = {},
): Response {
  const { headers, ...rest } = extra;
  return Response.json(
    { error: { code, message, ...rest } },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );
}

/** A small body limit: real requests are a few kilobytes at most. */
export const MAX_BODY_BYTES = 64 * 1024;

export type ParsedBody<T> =
  { ok: true; data: T } | { ok: false; response: Response };

/** Read and validate a JSON body, refusing anything oversized or malformed. */
export async function readJson<T>(
  request: Request,
  schema: ZodType<T>,
  maxBytes = MAX_BODY_BYTES,
): Promise<ParsedBody<T>> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxBytes) {
    return {
      ok: false,
      response: apiError(
        413,
        "payload_too_large",
        "That request is too large.",
      ),
    };
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return {
      ok: false,
      response: apiError(
        400,
        "invalid_request",
        "The request could not be read.",
      ),
    };
  }
  if (new TextEncoder().encode(text).length > maxBytes) {
    return {
      ok: false,
      response: apiError(
        413,
        "payload_too_large",
        "That request is too large.",
      ),
    };
  }

  let json: unknown;
  try {
    json = text.length > 0 ? JSON.parse(text) : {};
  } catch {
    return {
      ok: false,
      response: apiError(
        400,
        "invalid_request",
        "The request was not valid JSON.",
      ),
    };
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first?.path.length ? ` (${first.path.join(".")})` : "";
    return {
      ok: false,
      response: apiError(
        400,
        "invalid_request",
        `${first?.message ?? "The request is not valid."}${where}`,
      ),
    };
  }
  return { ok: true, data: parsed.data };
}

/**
 * Browsers always send Origin on a POST. Refuse one that is not this site.
 * Requests with no Origin (curl, tests) are allowed: they cannot be driven by
 * another website, and every route also needs the secret session token.
 */
export function isSameOrigin(request: Request, env: ServerEnv): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  const allowed = new Set<string>();
  try {
    allowed.add(new URL(env.APP_URL).origin);
  } catch {
    // APP_URL is validated at startup; ignore here.
  }
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    const proto =
      request.headers.get("x-forwarded-proto") ??
      new URL(request.url).protocol.replace(":", "");
    allowed.add(`${proto}://${host}`);
  }
  allowed.add(new URL(request.url).origin);
  return allowed.has(origin);
}

export function forbiddenOrigin(): Response {
  return apiError(
    403,
    "forbidden_origin",
    "This request did not come from PromptForge. Reload the page and try again.",
  );
}
