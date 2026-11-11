import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // PGlite is the in-memory database used when DATABASE_URL is empty. It ships
  // WebAssembly and must be loaded by Node as is, not bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
