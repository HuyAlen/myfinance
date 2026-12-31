import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A cache restored between Vercel builds once served an outdated stylesheet.
  experimental: { turbopackFileSystemCacheForBuild: false },
  async redirects() {
    return [
      {
        // Preserve legacy bookmarks without relying on a prerendered page redirect.
        source: "/financial-world",
        destination: "/",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
