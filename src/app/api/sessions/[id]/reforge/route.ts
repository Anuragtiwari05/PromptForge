import { reforge } from "@/lib/api/generate";

export const maxDuration = 300;

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/sessions/[id]/reforge">,
) {
  const { id } = await ctx.params;
  return reforge(request, id);
}
