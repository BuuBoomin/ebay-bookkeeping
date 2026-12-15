import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Stock moved into Listings: old links and Home Screen bookmarks go there.
  async redirects() {
    return [
      { source: "/stock", destination: "/listings", permanent: false },
      { source: "/stock/:path*", destination: "/listings", permanent: false },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
