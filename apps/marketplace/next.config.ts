import type { NextConfig } from "next";

const config: NextConfig = {
  // Served under /marketplace so apps/web can proxy it on the same origin.
  basePath: "/marketplace",
  transpilePackages: ["@robo/contracts"],
};
export default config;
