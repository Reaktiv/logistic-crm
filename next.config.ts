import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the dev-tools bubble sits on top of the sidebar's Logout button
  devIndicators: false,
  async redirects() {
    return [{ source: "/settings", destination: "/settings/companies", permanent: false }];
  },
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
