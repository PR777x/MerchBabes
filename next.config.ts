import type { NextConfig } from 'next';
import { readdirSync, readFileSync } from 'fs';

// Admin → Changes compares the SQL files shipped in this build with the ones run in Supabase.
const migrations = (() => { try { return readdirSync('supabase/migrations').filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).map((f) => f.replace(/\.sql$/, '')).sort().join(','); } catch { return ''; } })();
// The commit this build came from, when the build has git metadata (else Admin → Changes matches by time).
const commit = (() => {
  if (process.env.GIT_COMMIT_SHA || process.env.COMMIT_SHA) return String(process.env.GIT_COMMIT_SHA || process.env.COMMIT_SHA);
  try { const head = readFileSync('.git/HEAD', 'utf8').trim(); return head.startsWith('ref: ') ? readFileSync(`.git/${head.slice(5)}`, 'utf8').trim() : head; } catch { return ''; }
})();

const config: NextConfig = {
  poweredByHeader: false,
  // Build stamp shown in Admin → Health and attached to app error reports.
  env: {
    NEXT_PUBLIC_BUILD: process.env.NEXT_PUBLIC_BUILD || new Date().toISOString().slice(0, 16).replace(/[-:T]/g, ''),
    NEXT_PUBLIC_BUILT_AT: new Date().toISOString(),
    MB_MIGRATIONS: migrations,
    MB_COMMIT: commit,
  },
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
