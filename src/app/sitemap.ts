import type { MetadataRoute } from "next";

// Read APP_URL when asked, not once at build time.
export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.APP_URL || "http://localhost:3000";
  return [{ url: base, changeFrequency: "monthly", priority: 1 }];
}
