import Link from 'next/link';
import { followPerson, unfollowPerson } from '@/app/actions/people';
import { SubmitButton } from '@/components/SubmitButton';
import { loginHref } from '@/lib/signInReason';

/** Follow / Following toggle for a person. Signed-out visitors get a sign-in link instead. */
export function FollowPerson({ id, following, followsYou, returnTo, signedIn, small = true }: { id: string; following: boolean; followsYou?: boolean; returnTo: string; signedIn: boolean; small?: boolean }) {
  const cls = `btn ${following ? 'ghost' : ''} ${small ? 'sm' : ''}`.trim();
  if (!signedIn) return <Link className={cls} href={loginHref(returnTo, 'person')}>+ Follow</Link>;
  return following
    ? <form action={unfollowPerson.bind(null, id, returnTo)}><SubmitButton className={cls} pendingText="…">Following ✓</SubmitButton></form>
    : <form action={followPerson.bind(null, id, returnTo)}><SubmitButton className={cls} pendingText="…">{followsYou ? '+ Follow back' : '+ Follow'}</SubmitButton></form>;
}
