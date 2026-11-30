import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Photos are shrunk in the browser before upload, but leave headroom.
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
