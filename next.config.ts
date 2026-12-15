import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Playwright and local tools reach the dev server through the loopback IP
  // rather than `localhost`, which Next treats as a different origin.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
