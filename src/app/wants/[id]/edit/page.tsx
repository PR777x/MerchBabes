import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { db, requireUser } from '@/lib/supabase/server';
import { updateWant } from '@/app/actions/listings';
import { Banner } from '@/components/ui';
import { WantFields } from '@/components/ListingFields';
import { SubmitButton } from '@/components/SubmitButton';
import { pickableShows } from '@/lib/shows';

export const metadata = { title: 'Edit want · MerchBabes' };

export default async function EditWant({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const user = await requireUser(`/wants/${id}/edit`);
  const sp = await searchParams;
  const s = await db();
  const { data: w } = await s.from('wants').select('*').eq('id', id).maybeSingle();
  if (!w || w.owner_id !== user.id) notFound();
  if (!['open', 'cancelled'].includes(w.status)) redirect(`/wants/${id}?e=${encodeURIComponent('A want can’t be edited once a hero is locked in.')}`);
  const shows = await pickableShows(s, w.show_id);
  return (
    <div className="wrap page" style={{ maxWidth: 820 }}>
      <Link className="mono faint" href={`/wants/${id}`} style={{ textDecoration: 'none' }}>← Back to the want</Link>
      <h1>Edit want</h1>
      <Banner sp={sp} />
      <form action={updateWant.bind(null, id)} style={{ display: 'grid', gap: 18 }}>
        <WantFields d={w} editing shows={shows} />
        <div className="row"><SubmitButton pendingText="Saving…">Save changes</SubmitButton><Link className="btn ghost" href={`/wants/${id}`}>Cancel</Link></div>
      </form>
    </div>
  );
}
