import { requireUser } from '@/lib/supabase/server';
import { postShow } from '@/app/actions/shows';
import { Banner } from '@/components/ui';
import { ShowFields } from '@/components/ShowForm';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata = { title: 'Add a show · MerchBabes' };
const pick = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

export default async function NewShow({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser('/shows/new');
  const sp = await searchParams;
  const artist = pick(sp.artist, 60);
  return (
    <div className="wrap page" style={{ maxWidth: 820 }}>
      <h1>Add a show</h1>
      <Banner sp={sp} />
      <form action={postShow} style={{ display: 'grid', gap: 18 }}>
        <ShowFields d={{ lineup: artist ? [artist] : [], city: pick(sp.city, 60), venue: pick(sp.venue, 100) }} />
        <label className="row" style={{ gap: 8 }}><input type="checkbox" name="can_grab" /> I’m going and can grab merch for fans who can’t make it</label>
        <div className="notice">Most concerts, festivals and cons are added automatically every morning, so <a href="/shows" style={{ color: "var(--ember)" }}>search first</a>. If the same date and venue is already listed, you’ll be sent to it instead of making a duplicate.</div>
        <div><SubmitButton pendingText="Adding…">Add show</SubmitButton></div>
      </form>
    </div>
  );
}
