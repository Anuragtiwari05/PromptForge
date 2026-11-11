import { deleteShare } from "@/lib/api/share";

export async function DELETE(
  request: Request,
  ctx: RouteContext<"/api/share/[slug]">,
) {
  const { slug } = await ctx.params;
  return deleteShare(request, slug);
}
