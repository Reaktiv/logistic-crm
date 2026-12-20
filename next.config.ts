import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the dev-tools bubble sits on top of the sidebar's Logout button
  devIndicators: false,
  cacheComponents: true,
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
