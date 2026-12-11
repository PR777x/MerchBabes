import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // Build stamp shown in Admin → Health and attached to app error reports.
  env: { NEXT_PUBLIC_BUILD: process.env.NEXT_PUBLIC_BUILD || new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '') },
  experimental: { serverActions: { bodySizeLimit: '6mb' } }, // photo uploads up to 5 MB
  images: { remotePatterns: [{ protocol: 'https', hostname: '*.supabase.co' }] },
  async headers() {
    return [{
      source: '/(.*)',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    }];
  },
};
export default config;
