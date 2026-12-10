import { heroRate, replyLabel, type Trust } from '@/lib/trust';

/** One-line trust summary next to a name: deals, hero completion rate, reply speed, shows logged, member since. */
export function TrustLine({ t, role = 'hero' }: { t?: Trust; role?: 'hero' | 'fan' }) {
  if (!t) return null;
  const since = new Date(t.since).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const rate = role === 'hero' ? heroRate(t) : null;
  const bits: { text: string; tone?: 'good' | 'warn' }[] = [];
  if (!t.deals) bits.push({ text: 'New here, no deals yet' });
  else bits.push({ text: `${t.deals} deal${t.deals === 1 ? '' : 's'} done` });
  if (rate !== null) bits.push({ text: `${rate}% finished as hero`, tone: rate >= 90 ? 'good' : rate < 70 ? 'warn' : undefined });
  const r = replyLabel(t.reply_mins);
  if (r) bits.push({ text: r, tone: r === 'slow to reply' ? 'warn' : undefined });
  if (t.shows) bits.push({ text: `${t.shows} show${t.shows === 1 ? '' : 's'} logged` });
  bits.push({ text: `since ${since}` });
  return <div className="trust" aria-label="Trust summary">{bits.map((b, i) => <span key={i} className={b.tone ?? ''}>{b.text}</span>)}</div>;
}
