import Link from 'next/link';
import { db } from '@/lib/supabase/server';
import { postMessage } from '@/app/actions/listings';
import { ago } from '@/lib/format';
import { SubmitButton } from './SubmitButton';
import { scamFlags } from '@/lib/scam';

type Msg = { id: number; author_id: string; body: string; created_at: string };

/** A listing or order thread. Row-level security decides who can read and post. */
export async function Thread({ kind, id, userId, returnTo, names, handles = {}, canPost, closedNote }: {
  kind: 'want' | 'drop' | 'order'; id: string; userId: string | null; returnTo: string;
  names: Record<string, string>; handles?: Record<string, string>; canPost: boolean; closedNote?: string;
}) {
  const s = await db();
  const { data } = userId
    ? await s.from('messages').select('id,author_id,body,created_at').eq('thread_kind', kind).eq('thread_id', id).order('created_at').limit(200)
    : { data: [] as Msg[] };
  const msgs = (data ?? []) as Msg[];
  return (
    <section className="thread" id="thread" aria-label="Thread">
      <header><h3>Thread</h3><p className="faint" style={{ margin: 0, fontSize: 12 }}>Only the people on this {kind} can read it. Keep addresses, phone numbers and payment details out. The app handles those.</p></header>
      <div className="msgs">
        {msgs.length ? msgs.map((m) => (
          <div key={m.id} className={`msg ${m.author_id === userId ? 'mine' : ''}`}>
            <div className="mono faint">{handles[m.author_id] ? <Link href={`/u/${handles[m.author_id]}`} className="who">{names[m.author_id]}</Link> : names[m.author_id] ?? 'Someone'} · {ago(m.created_at)}</div>
            <div className="bub">{m.body}</div>
            {m.author_id !== userId && (() => { const f = scamFlags(m.body); return f.length ? <div className="scam" role="note"><b>Careful:</b> this message {f.join(', and ')}. Real fans won’t mind meeting at the show or using a payment with buyer protection. <Link href="/rules#safety">Safety tips</Link></div> : null; })()}
          </div>
        )) : <p className="faint" style={{ margin: 0 }}>{canPost ? 'No messages yet. Sort out sizing and timing here.' : closedNote ?? 'Join this listing to see the thread.'}</p>}
      </div>
      {canPost && (
        <form action={postMessage.bind(null, kind, id, returnTo)}>
          <label className="sr-only" htmlFor={`msg-${id}`}>Message</label>
          <textarea className="inp" name="body" id={`msg-${id}`} rows={2} maxLength={600} required placeholder="Write a message…" />
          <SubmitButton className="btn sm" pendingText="Sending…">Send</SubmitButton>
        </form>
      )}
    </section>
  );
}
