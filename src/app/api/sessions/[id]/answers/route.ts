import { submitAnswers } from "@/lib/api/sessions";

// Saving round 1 answers runs the clarifier again.
export const maxDuration = 60;

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/sessions/[id]/answers">,
) {
  const { id } = await ctx.params;
  return submitAnswers(request, id);
}
