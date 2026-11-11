import { skipQuestions } from "@/lib/api/sessions";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/sessions/[id]/skip">,
) {
  const { id } = await ctx.params;
  return skipQuestions(request, id);
}
