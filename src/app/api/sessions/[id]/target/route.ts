import { chooseTarget } from "@/lib/api/sessions";

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/sessions/[id]/target">,
) {
  const { id } = await ctx.params;
  return chooseTarget(request, id);
}
