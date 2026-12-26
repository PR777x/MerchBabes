import 'server-only';
import { randomBytes } from 'crypto';
import { admin } from '@/lib/supabase/admin';

/** The person's private calendar token, made on first use. Null before SQL 0013. */
export async function calToken(userId: string, fresh = false): Promise<string | null> {
  const svc = admin();
  if (!fresh) {
    const { data, error } = await svc.from('cal_tokens').select('token').eq('user_id', userId).maybeSingle();
    if (error) return null;
    if (data?.token) return data.token as string;
  }
  const token = randomBytes(24).toString('base64url');
  const { error } = await svc.from('cal_tokens').upsert({ user_id: userId, token, created_at: new Date().toISOString() });
  return error ? null : token;
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Lines longer than 75 bytes fold onto continuation lines, per the iCalendar spec, never in the middle of an emoji. */
const fold = (line: string) => { const out: string[] = []; let cur = '', n = 0; for (const ch of line) { const b = Buffer.byteLength(ch); if (n + b > 74) { out.push(cur); cur = ' '; n = 1; } cur += ch; n += b; } out.push(cur); return out.join('\r\n'); };
const day = (iso: string) => iso.replace(/-/g, '');
const nextDay = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10).replace(/-/g, ''); };

export type CalEvent = { uid: string; start: string; end?: string | null; title: string; place: string; url: string; notes: string };

export function ics(events: CalEvent[]) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MerchBabes//Shows//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:MerchBabes shows', 'X-PUBLISHED-TTL:PT6H', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@merchbabes.com`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day(e.start)}`, `DTEND;VALUE=DATE:${nextDay(e.end && e.end > e.start ? e.end : e.start)}`,
      `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(e.place)}`, `URL:${e.url}`, `DESCRIPTION:${esc(e.notes)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
