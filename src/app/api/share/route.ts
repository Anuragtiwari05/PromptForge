import { createShare } from "@/lib/api/share";

export function POST(request: Request) {
  return createShare(request);
}
