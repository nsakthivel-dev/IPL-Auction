import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname),
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/assets/:path*",
          destination: "/api/assets/:path*",
        },
      ],
    };
  },
};

export default nextConfig;
