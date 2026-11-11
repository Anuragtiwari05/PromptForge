import { createSession } from "@/lib/api/sessions";

// The first clarifier call can take a while, including retries and fallback.
export const maxDuration = 60;

export function POST(request: Request) {
  return createSession(request);
}
