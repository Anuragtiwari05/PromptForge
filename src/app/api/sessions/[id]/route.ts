import { getSession } from "@/lib/api/sessions";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/sessions/[id]">,
) {
  const { id } = await ctx.params;
  return getSession(request, id);
}
