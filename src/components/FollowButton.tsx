import Link from 'next/link';
import { follow, unfollow } from '@/app/actions/follows';
import { SubmitButton } from '@/components/SubmitButton';
import { loginHref } from '@/lib/signInReason';

const likeExact = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Which of these artists the user follows (lowercased). Empty before the follows table exists. */
export async function followedSet(s: any, userId: string | undefined, artists: string[]) {
  const out = new Set<string>();
  if (!userId || !artists.length) return out;
  const { data, error } = await s.from('follows').select('artist').eq('user_id', userId).limit(200);
  if (error) return out;
  const want = new Set(artists.map((a) => a.toLowerCase()));
  for (const r of data ?? []) if (want.has(r.artist.toLowerCase())) out.add(r.artist.toLowerCase());
  return out;
}
export { likeExact };

export function FollowButton({ artist, following, returnTo, signedIn, compact }: { artist: string; following: boolean; returnTo: string; signedIn: boolean; compact?: boolean }) {
  const label = compact ? artist : `Follow ${artist}`;
  if (!signedIn) return <Link className="follow" href={loginHref(returnTo, 'follow')}>+ {label}</Link>;
  return following
    ? <form action={unfollow.bind(null, artist, returnTo)}><SubmitButton className="follow on" pendingText="…">✓ {compact ? artist : `Following ${artist}`}</SubmitButton></form>
    : <form action={follow.bind(null, artist, returnTo)}><SubmitButton className="follow" pendingText="…">+ {label}</SubmitButton></form>;
}
