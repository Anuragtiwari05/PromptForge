import { editAnswers } from "@/lib/api/sessions";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/sessions/[id]/edit">,
) {
  const { id } = await ctx.params;
  return editAnswers(request, id);
}
