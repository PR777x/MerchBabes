import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { currentUser, db } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/supabase/admin';
import { people } from '@/lib/people';
import { addBoothPhotos, removeBoothPhoto, setGoing, setShowCancelled } from '@/app/actions/shows';
import { setListingRemoved } from '@/app/actions/safety';
import { KINDS, SHOW_COLS, dateRange, timeLabel, isPast, mergedInto, todayISO, type Show } from '@/lib/shows';
import { bandHref } from '@/lib/slug';
import { ago } from '@/lib/format';
import { env } from '@/lib/env';
import { Banner, Who } from '@/components/ui';
import { DateStub } from '@/components/DateStub';
import { VenuePanel } from '@/components/VenuePanel';
import { WantCard, DropCard } from '@/components/ListingCards';
import { FollowButton, followedSet } from '@/components/FollowButton';
import { PhotoPicker } from '@/components/PhotoPicker';
import { ShareButton } from '@/components/ShareButton';
import { TrustLine } from '@/components/Trust';
import { heroesAt } from '@/lib/going';
import { trustFor } from '@/lib/trust';
import { ReportForm } from '@/components/ReportForm';
import { PriceBoard, type Price, type Stock } from '@/components/PriceBoard';
import { SubmitButton } from '@/components/SubmitButton';
import { loginHref } from '@/lib/signInReason';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function load(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await (await db()).from('shows').select(SHOW_COLS).eq('id', id).maybeSingle();
  return data as Show | null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const e = await load((await params).id);
  if (!e) return { title: 'Show not found · MerchBabes' };
  const d = `${e.venue}, ${e.city} · ${dateRange(e)}${e.lineup.length ? ` · ${e.lineup.join(', ')}` : ''}`;
  return { title: `${e.name} · ${dateRange(e)} · MerchBabes`, description: `${d}. Heroes grabbing merch, the merch table price board, and every want and drop for this show.`, openGraph: { title: e.name, description: d } };
}

export default async function ShowPage({ params, searchParams }: Props) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, currentUser()]);
  const e = await load(id);
  if (!e || e.status === 'removed') { const kept = await mergedInto(await db(), id); if (kept) redirect(`/shows/${kept}`); }
  if (!e || (e.status === 'removed' && !user)) notFound();
  const s = await db();
  const path = `/shows/${id}`;
  const [{ data: goingRows }, { data: wants }, { data: drops }, { data: photos }, { data: me }, adminUser] = await Promise.all([
    user ? s.from('show_going').select('user_id,can_grab').eq('show_id', id).eq('user_id', user.id) : Promise.resolve({ data: [] }),
    s.from('wants').select('id,artist,item,size,max_cents,show_name,city,show_date,photo_url,status,created_at').eq('show_id', id).in('status', ['open', 'claimed', 'fulfilled']).order('created_at', { ascending: false }).limit(96),
    s.from('drops').select('id,artist,item,price_cents,qty,availability,sizes,show_name,city,show_date,photo_urls,status,created_at').eq('show_id', id).eq('status', 'available').order('created_at', { ascending: false }).limit(48),
    s.from('show_photos').select('id,user_id,url,created_at').eq('show_id', id).order('created_at').limit(60),
    user ? s.from('profiles').select('home_metro').eq('id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    user ? isAdmin(user.id) : Promise.resolve(false),
  ]);
  // Wants typed in by hand for the same band on the same date count too, even if not tied to this listing.
  const loose = e.lineup.length ? (await s.from('wants').select('id,artist,item,size,max_cents,show_name,city,show_date,photo_url,status,created_at')
    .is('show_id', null).in('status', ['open', 'fulfilled']).eq('show_date', e.starts_on)
    .or(e.lineup.slice(0, 8).map((a) => `artist.ilike."${a.replace(/["\\%_*]/g, '')}"`).join(',')).limit(24)).data ?? [] : [];
  const allWants = [...(wants ?? []), ...loose.filter((x: { id: string }) => !(wants ?? []).some((w: { id: string }) => w.id === x.id))];
  const filled = allWants.filter((w: { status: string }) => w.status === 'fulfilled'), stillWanted = allWants.filter((w: { status: string }) => w.status !== 'fulfilled');
  const [{ data: priceRows }, { data: stockRows }] = await Promise.all([
    s.from('merch_prices').select('id,user_id,item,price_cents,note,created_at').eq('show_id', id).order('created_at', { ascending: false }).limit(200),
    s.from('stock_reports').select('item,size,sold_out,created_at').eq('show_id', id).order('created_at', { ascending: false }).limit(300),
  ]);
  const prices = (priceRows ?? []) as Price[];
  // Who's going is private: you see your own row, and the heroes who offered to grab at this show.
  const mine = ((goingRows ?? []) as { user_id: string; can_grab: boolean }[])[0];
  const heroes = user ? await heroesAt(s, id) : [];
  const booth = (photos ?? []) as { id: string; user_id: string; url: string }[];
  const { names, handles } = await people([e.created_by, ...heroes.map((g) => g.user_id), ...booth.map((b) => b.user_id), ...prices.map((p) => p.user_id)]);
  const trust = await trustFor(heroes.map((g) => g.user_id));
  const past = isPast(e), live = e.status === 'listed' && !past, owner = user?.id === e.created_by;
  const artists = e.lineup.length ? e.lineup : [];
  const followed = await followedSet(s, user?.id, artists);
  const enc = encodeURIComponent;
  const prefill = `show_id=${e.id}${artists[0] ? `&artist=${enc(artists[0])}` : ''}`;

  return (
    <div className="wrap page">
      <Link className="mono faint" href="/shows" style={{ textDecoration: 'none' }}>← Shows &amp; cons</Link>
      <Banner sp={sp} />
      {e.status === 'removed' && <div className="banner err">This show was removed by the board admin.</div>}
      {e.poster_url && <div className="ebanner"><img src={e.poster_url} alt={`Poster for ${e.name}`} /></div>}

      <div className="show-head">
        <DateStub date={e.starts_on} end={e.ends_on} />
        <div style={{ minWidth: 0, display: 'grid', gap: 10 }}>
          <div className="row" style={{ gap: 6 }}><span className={`st k-${e.kind}`}>{KINDS[e.kind] ?? 'Other'}</span>{e.status === 'cancelled' && <span className="st cancelled">Cancelled</span>}{e.status_note && e.status !== 'cancelled' && <span className="st claimed">{e.status_note}</span>}{past && <span className="st closed">Past</span>}</div>
          <h1 style={{ fontSize: 'clamp(40px,7vw,84px)', overflowWrap: 'anywhere' }}>{e.name}</h1>
          <div className="dim">{dateRange(e)}{e.doors ? ` · ${timeLabel(e)}` : ''} · {e.venue}, {e.city}</div>
          {!!artists.length && <div className="lineup" aria-label="Lineup">{artists.map((a, i) => <Link key={a} href={bandHref(a)} className={i === 0 ? 'head' : ''}>{a}</Link>)}</div>}
          {!!artists.length && <div className="row" style={{ gap: 6 }}>{artists.slice(0, 4).map((a) => <FollowButton key={a} artist={a} compact following={followed.has(a.toLowerCase())} returnTo={path} signedIn={!!user} />)}</div>}
          <div className="row">
            {user && live && (mine
              ? <>
                  <form action={setGoing.bind(null, id, 'off', path)}><SubmitButton className="going on big" pendingText="…">{mine.can_grab ? '✓ Going · can grab merch' : '✓ Going'}</SubmitButton></form>
                  <form action={setGoing.bind(null, id, mine.can_grab ? 'going' : 'grab', path)}><SubmitButton className="btn ghost sm" pendingText="…">{mine.can_grab ? 'Stop offering to grab' : 'I can grab merch for others'}</SubmitButton></form>
                </>
              : <>
                  <form action={setGoing.bind(null, id, 'going', path)}><SubmitButton className="going big" pendingText="…">I’m going</SubmitButton></form>
                  <form action={setGoing.bind(null, id, 'grab', path)}><SubmitButton className="btn ghost sm" pendingText="…">Going, and I can grab merch</SubmitButton></form>
                </>)}
            {!user && live && <Link className="going big" href={loginHref(path, 'going')}>I’m going</Link>}
            {e.ticket_url && <a className="btn sm" href={e.ticket_url} target="_blank" rel="noopener noreferrer">Tickets ›</a>}
            {mine && e.starts_on <= todayISO() && (e.ends_on ?? e.starts_on) >= todayISO() && <Link className="btn sm" href="/tonight">Show night mode</Link>}
            <a className="btn ghost sm" href={`${path}/calendar`}>Add to calendar</a>
            <ShareButton url={`${env.siteUrl}${path}`} title={`${e.name} · ${dateRange(e)}`} />
          </div>
          <div className="row" style={{ gap: 10 }}>
            <span className="mono dim">{e.going_count} going</span>
            {user && live && <span className="faint" style={{ fontSize: 12 }}>{mine?.can_grab ? 'Fans on this page can see you’re grabbing merch here. Nobody sees your other shows.' : 'Only you see that you’re going. Offer to grab and fans on this page will see you.'}</span>}
          </div>
        </div>
      </div>

      {e.notes && <p className="dim" style={{ margin: 0, maxWidth: '70ch', whiteSpace: 'pre-wrap' }}>{e.notes}</p>}

      {user && <section style={{ display: 'grid', gap: 10 }}>
        <h2>Heroes who can grab · {heroes.length}</h2>
        {heroes.length ? <div className="list">{heroes.map((g) => (
          <div key={g.user_id} className="li"><div style={{ minWidth: 0, display: 'grid', gap: 3 }}><Who id={g.user_id} p={{ names, handles }} /><TrustLine t={trust[g.user_id]} /></div>{g.user_id !== user?.id && live && <Link className="btn ghost sm" href={`/shows/${id}/ask?hero=${g.user_id}`}>Ask them to grab</Link>}</div>))}</div>
          : <p className="dim" style={{ margin: 0 }}>Nobody has offered to grab merch at this show yet.{live ? ' Going? Tap “Going, and I can grab merch” above.' : ''}</p>}
      </section>}

      <PriceBoard showId={id} prices={prices} stock={(stockRows ?? []) as Stock[]} userId={user?.id} canAdd={!!user && e.status !== 'removed'} returnTo={`${path}#prices`} names={names} />

      <VenuePanel venue={e.venue} address={e.address} city={e.city} homeMetro={(me as { home_metro?: string } | null)?.home_metro ?? null} signedIn={!!user} />

      <section style={{ display: 'grid', gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}><h2>Merch booth · {booth.length}</h2></div>
        {booth.length ? <div className="booth">{booth.map((b) => (
          <figure key={b.id}>
            <a href={b.url} target="_blank" rel="noopener noreferrer"><img src={b.url} alt={`Merch booth photo from ${names[b.user_id] ?? 'a fan'}`} loading="lazy" /></a>
            <figcaption className="row" style={{ justifyContent: 'space-between' }}><span className="faint" style={{ fontSize: 12 }}>From {names[b.user_id] ?? 'a fan'}</span>
              {(b.user_id === user?.id || adminUser) && <form action={removeBoothPhoto.bind(null, id, b.id)}><button className="linkbtn" type="submit">Remove</button></form>}</figcaption>
          </figure>))}</div>
          : <p className="faint" style={{ margin: 0 }}>No booth photos yet. If you see the merch table or the official merch post, add it so fans know what exists.</p>}
        {user && e.status === 'listed' && <details><summary className="mono dim" style={{ cursor: 'pointer' }}>+ Add booth photos</summary>
          <form action={addBoothPhotos.bind(null, id)} style={{ display: 'grid', gap: 10, marginTop: 10 }}>
            <PhotoPicker name="photos" max={6} hint="The merch table, the price board, or the official merch post." />
            <div><SubmitButton className="btn sm" pendingText="Uploading…">Add photos</SubmitButton></div>
          </form></details>}
      </section>

      <section style={{ display: 'grid', gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}><h2>Wants for this show · {stillWanted.length}</h2>{live && <Link className="btn sm" href={`/wants/new?${prefill}`}>Post a want for this show</Link>}</div>
        {stillWanted.length ? <div className="grid">{stillWanted.map((w: any) => <WantCard key={w.id} w={w} />)}</div> : <p className="faint" style={{ margin: 0 }}>{filled.length ? 'Nothing left to grab. Every want for this show is fulfilled.' : 'No wants tied to this show yet.'}</p>}
        {filled.length > 0 && <><h3>Fulfilled by heroes · {filled.length}</h3><div className="grid">{filled.map((w: any) => <WantCard key={w.id} w={w} />)}</div></>}
      </section>

      <section style={{ display: 'grid', gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}><h2>Hero drops · {drops?.length ?? 0}</h2>{live && <Link className="btn ghost sm" href={`/drops/new?${prefill}`}>Post a drop for this show</Link>}</div>
        {drops?.length ? <div className="grid">{drops.map((d: any) => <DropCard key={d.id} d={d} />)}</div> : <p className="faint" style={{ margin: 0 }}>No heroes have posted drops for this show yet.</p>}
      </section>

      <div className="panel">
        <p className="dim" style={{ margin: 0 }}>{e.created_by ? <>Listed by <Who id={e.created_by} p={{ names, handles }} /> · {ago(e.created_at)}</> : <>Added automatically from Ticketmaster · {ago(e.created_at)}</>}{e.created_by && e.ticket_url ? ' · ticket link from Ticketmaster' : ''}</p>
        <div className="row">
          {owner && e.status !== 'removed' && <Link className="btn ghost sm" href={`${path}/edit`}>Edit show</Link>}
          {owner && e.status === 'listed' && <form action={setShowCancelled.bind(null, id, true)}><SubmitButton className="btn danger sm" pendingText="…">Mark cancelled</SubmitButton></form>}
          {owner && e.status === 'cancelled' && <form action={setShowCancelled.bind(null, id, false)}><SubmitButton className="btn ghost sm" pendingText="…">It’s back on</SubmitButton></form>}
          {adminUser && e.status !== 'removed' && <form action={setListingRemoved.bind(null, 'show', id, true, path)}><SubmitButton className="btn danger sm" pendingText="…">Remove (admin)</SubmitButton></form>}
          {adminUser && e.status === 'removed' && <form action={setListingRemoved.bind(null, 'show', id, false, path)}><SubmitButton className="btn ghost sm" pendingText="…">Restore (admin)</SubmitButton></form>}
        </div>
        {user && !owner && <ReportForm kind="show" id={id} returnTo={path} />}
      </div>
    </div>
  );
}
