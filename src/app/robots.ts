import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'https://merchbabes.com').replace(/\/$/, '');
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/orders', '/me', '/welcome', '/login', '/api/', '/auth/'] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
