import Link from 'next/link';
import { requireUser, db } from '@/lib/supabase/server';
import { postDrop } from '@/app/actions/listings';
import { paymentsOn } from '@/lib/settings';
import { Banner } from '@/components/ui';
import { DropFields } from '@/components/ListingFields';
import { BetaNote } from '@/components/BetaNote';
import { pickableShows } from '@/lib/shows';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata = { title: 'Post a hero drop · MerchBabes' };
const pick = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

export default async function NewDrop({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/drops/new');
  const sp = await searchParams;
  const pay = await paymentsOn();
  const { data: me } = pay ? await (await db()).from('profiles').select('payouts_ready').eq('id', user.id).single() : { data: null };
  const showId = typeof sp.show_id === 'string' ? sp.show_id : null;
  const shows = await pickableShows(await db(), showId);
  const d = { show_id: showId, artist: pick(sp.artist, 80), item: pick(sp.item, 120), show_name: pick(sp.show, 100), city: pick(sp.city, 60), venue: pick(sp.venue, 100) };
  return (
    <div className="wrap page" style={{ maxWidth: 820 }}>
      <h1>Post a hero drop</h1>
      <Banner sp={sp} />
      {pay && !me?.payouts_ready && <div className="notice"><b>Set up payouts first.</b> Drops pay out to your Stripe account. <Link href="/me/settings#payouts" style={{ color: 'var(--ember)' }}>Set up payouts →</Link></div>}
      <form action={postDrop} style={{ display: 'grid', gap: 18 }}>
        <DropFields d={d} shows={shows} />
        {!pay && <BetaNote />}
        <div><SubmitButton pendingText="Posting…">Post drop</SubmitButton></div>
      </form>
    </div>
  );
}
