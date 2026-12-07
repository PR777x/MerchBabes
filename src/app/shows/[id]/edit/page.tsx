import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, requireUser } from '@/lib/supabase/server';
import { updateShow } from '@/app/actions/shows';
import { SHOW_COLS, type Show } from '@/lib/shows';
import { Banner } from '@/components/ui';
import { ShowFields } from '@/components/ShowForm';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata = { title: 'Edit show · MerchBabes' };

export default async function EditShow({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const user = await requireUser(`/shows/${id}/edit`);
  const sp = await searchParams;
  const { data } = await (await db()).from('shows').select(SHOW_COLS).eq('id', id).maybeSingle();
  const e = data as Show | null;
  if (!e || e.created_by !== user.id || e.status === 'removed') notFound();
  return (
    <div className="wrap page" style={{ maxWidth: 820 }}>
      <Link className="mono faint" href={`/shows/${id}`} style={{ textDecoration: 'none' }}>← Back to the show</Link>
      <h1>Edit show</h1>
      <Banner sp={sp} />
      <form action={updateShow.bind(null, id)} style={{ display: 'grid', gap: 18 }}>
        <ShowFields d={e} editing />
        <div className="row"><SubmitButton pendingText="Saving…">Save changes</SubmitButton><Link className="btn ghost" href={`/shows/${id}`}>Cancel</Link></div>
      </form>
    </div>
  );
}
