import type { NextConfig } from "next";

const marketplaceUrl = process.env.MARKETPLACE_URL ?? "http://localhost:3001";

const config: NextConfig = {
  transpilePackages: ["@robo/contracts"],
  async rewrites() {
    return [
      { source: "/marketplace", destination: `${marketplaceUrl}/marketplace` },
      { source: "/marketplace/:path*", destination: `${marketplaceUrl}/marketplace/:path*` },
    ];
  },
};
export default config;
