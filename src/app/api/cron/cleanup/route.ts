import { runCleanup } from "@/lib/api/cron";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return runCleanup(request);
}
