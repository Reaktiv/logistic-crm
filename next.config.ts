import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the dev-tools bubble sits on top of the sidebar's Logout button
  devIndicators: false,
  // `next dev` only: let phones / other computers on the local network open the app
  // at http://<this-computer-ip>:3000 (private address ranges; one "*" = one number).
  allowedDevOrigins: ["10.*.*.*", "192.168.*.*", "172.*.*.*"],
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
