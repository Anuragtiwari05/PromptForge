import { refine } from "@/lib/api/generate";

export const maxDuration = 300;

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/sessions/[id]/refine">,
) {
  const { id } = await ctx.params;
  return refine(request, id);
}
