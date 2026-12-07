import type { Metadata } from 'next';
import { db, requireUser } from '@/lib/supabase/server';
import { markAllRead } from '@/app/actions/notifications';
import { ago } from '@/lib/format';
import { Banner } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata: Metadata = { title: 'Notifications · MerchBabes' };
type N = { id: number; title: string; body: string; read_at: string | null; created_at: string };

export default async function Notifications({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser('/notifications');
  const sp = await searchParams;
  const { data, error } = await (await db()).from('notifications').select('id,title,body,read_at,created_at').order('created_at', { ascending: false }).limit(60);
  const rows = (data ?? []) as N[];
  const unread = rows.filter((r) => !r.read_at).length;
  return (
    <div className="wrap page" style={{ maxWidth: 760 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1>Notifications</h1>
        {unread > 0 && <form action={markAllRead}><SubmitButton className="btn ghost sm" pendingText="…">Mark all read</SubmitButton></form>}
      </div>
      <Banner sp={sp} />
      {error ? <p className="dim">Notifications aren’t switched on yet. They start once the latest database update is run.</p>
        : rows.length ? <div className="list">{rows.map((r) => (
          // Plain link, not prefetched: opening it marks it read.
          <a key={r.id} className={`li note${r.read_at ? '' : ' unread'}`} href={`/notifications/${r.id}`}>
            <div style={{ minWidth: 0 }}>
              <div className="t">{!r.read_at && <span className="dot" aria-label="Unread" />}{r.title}</div>
              {r.body && <div className="s clamp">{r.body}</div>}
            </div>
            <span className="mono faint" style={{ whiteSpace: 'nowrap' }}>{ago(r.created_at)}</span>
          </a>))}</div>
        : <p className="dim">Nothing yet. You’ll hear about offers, claims, messages and order updates here.</p>}
    </div>
  );
}
