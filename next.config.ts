import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingIncludes: {
    "/api/reels/generate": ["./fonts/**/*"],
  },
};

export default nextConfig;
