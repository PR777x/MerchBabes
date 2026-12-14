import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';
import { CAT_KEYS, DIGEST_CATS, type Cat } from '@/lib/prefs';

/**
 * One-click unsubscribe for every email (Gmail and Yahoo expect it on mail people get regularly).
 * Each link is signed for one person and one kind of email, so nobody can unsubscribe someone else.
 * The signing key is derived from the server's Supabase key, so there's no extra secret to set up.
 */
export type Scope = Cat | 'digest';
const SCOPES: Scope[] = [...CAT_KEYS, 'digest'];
export const isScope = (s: string): s is Scope => (SCOPES as string[]).includes(s);

function sign(userId: string, scope: Scope) {
  return createHmac('sha256', `mb-unsubscribe:${env.supabaseServiceKey}`).update(`${userId}|${scope}`).digest('base64url').slice(0, 32);
}

export function validUnsub(userId: string, scope: string, token: string) {
  if (!/^[0-9a-f-]{36}$/.test(userId) || !isScope(scope) || typeof token !== 'string') return false;
  const want = Buffer.from(sign(userId, scope)), got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

export const unsubUrl = (userId: string, scope: Scope) => `${env.siteUrl}/api/unsubscribe?u=${userId}&s=${scope}&t=${sign(userId, scope)}`;

/** Headers for Resend's `headers` field: the link mail apps show as "Unsubscribe", and RFC 8058 one-click. */
export const unsubHeaders = (userId: string, scope: Scope) => ({
  'List-Unsubscribe': `<${unsubUrl(userId, scope)}>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
});

/** Which categories a scope turns email off for. The morning email covers every non-instant category. */
export const catsFor = (scope: Scope): Cat[] => (scope === 'digest' ? [...DIGEST_CATS] : [scope]);

const LABEL: Record<Scope, string> = {
  digest: 'the morning email', deals: 'deal emails', messages: 'message emails', asks: 'emails about asks', shows: 'emails about your shows',
  bands: 'emails about bands you follow', matches: 'search-match emails', people: 'emails about people you follow', news: 'news emails',
};
export const scopeLabel = (scope: Scope) => LABEL[scope];
