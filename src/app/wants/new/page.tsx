import { db, requireUser } from '@/lib/supabase/server';
import { pickableShows } from '@/lib/shows';
import { postWant } from '@/app/actions/listings';
import { paymentsOn } from '@/lib/settings';
import { Banner } from '@/components/ui';
import { WantFields } from '@/components/ListingFields';
import { BetaNote } from '@/components/BetaNote';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata = { title: 'Post a want · MerchBabes' };
const pick = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

export default async function NewWant({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const showId = typeof sp.show_id === 'string' ? sp.show_id : null;
  // Signing in comes back to the same form, with the show and band still filled in.
  const keep = new URLSearchParams(['show_id', 'artist'].flatMap((k) => (typeof sp[k] === 'string' ? [[k, (sp[k] as string).slice(0, 80)]] : []))).toString();
  await requireUser(`/wants/new${keep ? `?${keep}` : ''}`);
  const [pay, shows] = await Promise.all([paymentsOn(), pickableShows(await db(), showId)]);
  const d = { show_id: showId, artist: pick(sp.artist, 80), item: pick(sp.item, 120), show_name: pick(sp.show, 100), city: pick(sp.city, 60), venue: pick(sp.venue, 100), show_date: /^\d{4}-\d{2}-\d{2}$/.test(String(sp.date)) ? String(sp.date) : null };
  return (
    <div className="wrap page" style={{ maxWidth: 820 }}>
      <h1>Post a want</h1>
      <Banner sp={sp} />
      <form action={postWant} style={{ display: 'grid', gap: 18 }}>
        <WantFields d={d} shows={shows} />
        {pay ? <div className="notice">At checkout you’ll pay the hero’s price plus <b>shipping</b> and a <b>trust fee</b>. The money is held until you confirm the item arrived.</div> : <BetaNote />}
        <div><SubmitButton pendingText="Posting…">Post to the board</SubmitButton></div>
      </form>
    </div>
  );
}
