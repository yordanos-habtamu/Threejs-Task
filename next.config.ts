import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: false, // Prevents double-mounting WebGL contexts in dev
  experimental: {
    serverActions: {
      bodySizeLimit: '15mb',
    },
  },
};

export default nextConfig;
