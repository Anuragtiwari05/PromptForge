import type { MetadataRoute } from "next";

// Read APP_URL when asked, not once at build time.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.APP_URL || "http://localhost:3000";
  return {
    // Shared prompts are private by link, so they are kept out of search.
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/p/"] },
    sitemap: `${base}/sitemap.xml`,
  };
}
