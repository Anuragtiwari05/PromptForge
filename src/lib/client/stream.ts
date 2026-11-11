import { ApiError, errorFromPayload, NETWORK_MESSAGE } from "@/lib/client/api";
import { streamEventSchema, type StreamEvent } from "@/lib/forge/schemas";

/**
 * POST to a streaming route and call `onEvent` for each event as it arrives
 * (one JSON object per line). Throws an ApiError if the request is refused,
 * and lets an AbortError through so the caller can tell a Stop from a failure.
 */
export async function streamRequest(
  path: string,
  options: {
    token: string;
    body?: unknown;
    signal: AbortSignal;
    onEvent: (event: StreamEvent) => void;
  },
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-session-token": options.token,
      },
      body: JSON.stringify(options.body ?? {}),
      cache: "no-store",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new ApiError("network", NETWORK_MESSAGE);
  }

  if (!response.ok) {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    throw errorFromPayload(response.status, payload);
  }
  if (!response.body) {
    throw new ApiError(
      "server_error",
      "PromptForge sent back something unexpected. Try again.",
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";

  const flush = (line: string) => {
    if (!line.trim()) return;
    try {
      const parsed = streamEventSchema.safeParse(JSON.parse(line));
      if (parsed.success) options.onEvent(parsed.data);
    } catch {
      // A malformed line is skipped. The final events still arrive.
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffered += decoder.decode(value, { stream: true });
      let newline = buffered.indexOf("\n");
      while (newline >= 0) {
        flush(buffered.slice(0, newline));
        buffered = buffered.slice(newline + 1);
        newline = buffered.indexOf("\n");
      }
    }
    flush(buffered);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    // The connection dropped mid-stream.
    throw new ApiError("network", NETWORK_MESSAGE);
  }
}
