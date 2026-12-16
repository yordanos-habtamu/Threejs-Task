import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: false, // Prevents double-mounting WebGL contexts in dev
  allowedDevOrigins: [
    '*.ngrok-free.app',
    '*.ngrok-free.dev',
    '*.ngrok.io',
    '*.ngrok.app',
    '*.trycloudflare.com',
    'localhost',
    '127.0.0.1',
  ],
  experimental: {
    serverActions: {
      bodySizeLimit: '15mb',
    },
  },
};

export default nextConfig;
