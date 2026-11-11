import { rescore } from "@/lib/api/generate";

export const maxDuration = 60;

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/sessions/[id]/score">,
) {
  const { id } = await ctx.params;
  return rescore(request, id);
}
