import type { ZodType } from "zod";
import {
  apiErrorBodySchema,
  sessionResponseSchema,
  type AnswersRequest,
  type SessionResponse,
  type Target,
} from "@/lib/session/schemas";

/**
 * The browser's view of the session API. Every response is validated with zod
 * before the UI sees it, and every failure becomes an ApiError whose message is
 * safe to show as is.
 */

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryAfterSeconds?: number;
  readonly retryable: boolean;

  constructor(
    code: string,
    message: string,
    options: {
      status?: number;
      retryAfterSeconds?: number;
      retryable?: boolean;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = options.status ?? 0;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.retryable = options.retryable ?? true;
  }
}

const NETWORK_MESSAGE =
  "PromptForge couldn't be reached. Check your connection and try again.";

async function call<T>(
  path: string,
  options: {
    method?: "GET" | "POST";
    body?: unknown;
    token?: string;
    schema: ZodType<T>;
  },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "POST",
      headers: {
        "content-type": "application/json",
        ...(options.token ? { "x-session-token": options.token } : {}),
      },
      body:
        options.method === "GET"
          ? undefined
          : JSON.stringify(options.body ?? {}),
      cache: "no-store",
    });
  } catch {
    throw new ApiError("network", NETWORK_MESSAGE);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(
      "server_error",
      "PromptForge sent back something unexpected. Try again.",
      {
        status: response.status,
      },
    );
  }

  if (!response.ok) {
    const parsed = apiErrorBodySchema.safeParse(payload);
    if (parsed.success) {
      const { code, message, retryAfterSeconds, retryable } = parsed.data.error;
      throw new ApiError(code, message, {
        status: response.status,
        retryAfterSeconds,
        // A limit or a missing session will not fix itself by retrying at once.
        retryable:
          retryable ?? (code !== "rate_limited" && code !== "not_found"),
      });
    }
    throw new ApiError(
      "server_error",
      "Something went wrong. Try again in a moment.",
      {
        status: response.status,
      },
    );
  }

  const parsed = options.schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError(
      "server_error",
      "PromptForge sent back something unexpected. Try again.",
      {
        status: response.status,
      },
    );
  }
  return parsed.data;
}

const base = "/api/sessions";

export function createSession(args: {
  input: string;
  context?: string;
  turnstileToken?: string;
}): Promise<SessionResponse> {
  return call(base, { body: args, schema: sessionResponseSchema });
}

export function fetchSession(
  id: string,
  token: string,
): Promise<SessionResponse> {
  return call(`${base}/${id}`, {
    method: "GET",
    token,
    schema: sessionResponseSchema,
  });
}

export function sendAnswers(
  id: string,
  token: string,
  answers: AnswersRequest["answers"],
): Promise<SessionResponse> {
  return call(`${base}/${id}/answers`, {
    token,
    body: { answers },
    schema: sessionResponseSchema,
  });
}

export function sendSkip(id: string, token: string): Promise<SessionResponse> {
  return call(`${base}/${id}/skip`, { token, schema: sessionResponseSchema });
}

export function sendTarget(
  id: string,
  token: string,
  target: Target,
): Promise<SessionResponse> {
  return call(`${base}/${id}/target`, {
    token,
    body: { target },
    schema: sessionResponseSchema,
  });
}

export function sendEdit(id: string, token: string): Promise<SessionResponse> {
  return call(`${base}/${id}/edit`, { token, schema: sessionResponseSchema });
}
