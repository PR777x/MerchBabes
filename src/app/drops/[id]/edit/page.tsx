import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, requireUser } from '@/lib/supabase/server';
import { updateDrop } from '@/app/actions/listings';
import { Banner } from '@/components/ui';
import { DropFields } from '@/components/ListingFields';
import { SubmitButton } from '@/components/SubmitButton';
import { pickableShows } from '@/lib/shows';

export const metadata = { title: 'Edit drop · MerchBabes' };

export default async function EditDrop({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const user = await requireUser(`/drops/${id}/edit`);
  const sp = await searchParams;
  const s = await db();
  const { data: d } = await s.from('drops').select('*').eq('id', id).maybeSingle();
  if (!d || d.hero_id !== user.id || d.status === 'removed') notFound();
  const shows = await pickableShows(s, d.show_id);
  return (
    <div className="wrap page" style={{ maxWidth: 820 }}>
      <Link className="mono faint" href={`/drops/${id}`} style={{ textDecoration: 'none' }}>← Back to the drop</Link>
      <h1>Edit drop</h1>
      <Banner sp={sp} />
      <p className="dim" style={{ margin: 0 }}>Changes apply to new claims. Deals you already accepted keep their price.</p>
      <form action={updateDrop.bind(null, id)} style={{ display: 'grid', gap: 18 }}>
        <DropFields d={d} editing shows={shows} />
        <div className="row"><SubmitButton pendingText="Saving…">Save changes</SubmitButton><Link className="btn ghost" href={`/drops/${id}`}>Cancel</Link></div>
      </form>
    </div>
  );
}
