import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  images: {
    unoptimized: true,
  },
  // Trailing slashes for Cloudflare Pages
  trailingSlash: true,
};

export default nextConfig;
