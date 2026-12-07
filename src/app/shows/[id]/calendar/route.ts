import { publicDb } from '@/lib/supabase/public';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const ymd = (iso: string) => iso.replace(/-/g, '');
const nextDay = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
/** Folds lines at 75 octets as the iCalendar spec requires. */
const fold = (line: string) => line.match(/.{1,74}/g)!.join('\r\n ');

/** "Add to calendar": an .ics file any phone or calendar app can open. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found', { status: 404 });
  const { data: e } = await publicDb().from('shows').select('id,name,lineup,starts_on,ends_on,doors,venue,address,city,notes,status').eq('id', id).neq('status', 'removed').maybeSingle();
  if (!e) return new Response('Not found', { status: 404 });
  const url = `${env.siteUrl}/shows/${e.id}`;
  const when = e.doors && !e.ends_on
    ? [`DTSTART:${ymd(e.starts_on)}T${e.doors.replace(':', '')}00`, `DURATION:PT4H`]
    : [`DTSTART;VALUE=DATE:${ymd(e.starts_on)}`, `DTEND;VALUE=DATE:${ymd(nextDay(e.ends_on ?? e.starts_on))}`];
  const desc = [e.lineup?.length ? `Lineup: ${e.lineup.join(', ')}` : '', e.doors ? `Doors ${e.doors}` : '', e.notes ?? '', `Wants, drops and who's going: ${url}`].filter(Boolean).join('\n');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MerchBabes//Shows//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${e.id}@merchbabes`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, ...when,
    `SUMMARY:${esc(`${e.status === 'cancelled' ? 'CANCELLED: ' : ''}${e.name}`)}`,
    `LOCATION:${esc([e.venue, e.address, e.city].filter(Boolean).join(', '))}`,
    `DESCRIPTION:${esc(desc)}`, `URL:${url}`, 'END:VEVENT', 'END:VCALENDAR',
  ].map(fold);
  const file = e.name.replace(/[^\w-]+/g, '-').replace(/-+/g, '-').slice(0, 50) || 'show';
  return new Response(lines.join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${file}.ics"`, 'Cache-Control': 'no-store' },
  });
}
