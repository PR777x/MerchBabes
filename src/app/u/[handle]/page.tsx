import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, currentUser } from '@/lib/supabase/server';
import { loadProfile } from '@/lib/profile';
import { ProfileView } from '@/components/ProfileView';

type Props = { params: Promise<{ handle: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const p = await loadProfile(await db(), 'handle', handle.toLowerCase());
  if (!p) return { title: 'Not found · MerchBabes' };
  if (p.hidden) return { title: `@${p.handle} · MerchBabes`, robots: { index: false } };
  const name = p.display_name || `@${p.handle}`;
  return { title: `${name} (@${p.handle}) · MerchBabes`, description: p.bio || `${name}’s wants, drops, shows and reputation on MerchBabes.` };
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const [{ handle }, sp, user] = await Promise.all([params, searchParams, currentUser()]);
  const s = await db();
  const p = await loadProfile(s, 'handle', handle.toLowerCase());
  if (!p) notFound();
  // Taking a break: the profile shows nothing but the handle. Listings and deals still work.
  if (p.hidden && user?.id !== p.id) return (
    <div className="wrap page" style={{ maxWidth: 640 }}>
      <span className="mono faint">@{p.handle}</span>
      <h1>This profile is private</h1>
      <p className="dim" style={{ margin: 0 }}>{p.display_name === 'Deleted account' ? 'This account was deleted.' : 'They’ve hidden their profile for now. You can still reply to their listings and finish any deal you have with them.'}</p>
      <div className="row"><Link className="btn ghost" href="/">Back to the board</Link></div>
    </div>
  );
  return <ProfileView p={p} user={user} sp={sp} />;
}
