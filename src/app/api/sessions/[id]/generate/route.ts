import { generate } from "@/lib/api/generate";

// Streaming functions get up to 300 s on every Vercel plan (Fluid Compute default).
export const maxDuration = 300;

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/sessions/[id]/generate">,
) {
  const { id } = await ctx.params;
  return generate(request, id);
}
