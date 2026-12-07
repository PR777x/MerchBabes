import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { db, currentUser } from '@/lib/supabase/server';
import { loadProfile } from '@/lib/profile';
import { ProfileView } from '@/components/ProfileView';

type Props = { params: Promise<{ handle: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const p = await loadProfile(await db(), 'handle', handle.toLowerCase());
  if (!p) return { title: 'Not found · MerchBabes' };
  const name = p.display_name || `@${p.handle}`;
  return { title: `${name} (@${p.handle}) · MerchBabes`, description: p.bio || `${name}’s wants, drops, shows and reputation on MerchBabes.` };
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const [{ handle }, sp, user] = await Promise.all([params, searchParams, currentUser()]);
  const s = await db();
  const p = await loadProfile(s, 'handle', handle.toLowerCase());
  if (!p) notFound();
  return <ProfileView p={p} user={user} sp={sp} />;
}
