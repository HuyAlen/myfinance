import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
