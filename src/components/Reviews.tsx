import Link from 'next/link';
import { leaveReview } from '@/app/actions/reviews';
import { ago } from '@/lib/format';
import { SubmitButton } from '@/components/SubmitButton';

export type Review = { id: string; reviewer_id: string; subject_id: string; rating: 'up' | 'down'; body: string; created_at: string };

/** On a completed deal: leave a review, or see the ones already left. */
export function DealReviews({ orderId, userId, otherName, reviews }: { orderId: string; userId: string; otherName: string; reviews: Review[] }) {
  const mine = reviews.find((r) => r.reviewer_id === userId), theirs = reviews.find((r) => r.subject_id === userId);
  return (
    <section className="panel">
      <h3>Reviews</h3>
      {mine ? <p className="dim" style={{ margin: 0 }}>You gave {otherName} a {mine.rating === 'up' ? 'thumbs up' : 'thumbs down'}{mine.body ? `: “${mine.body}”` : '.'}</p>
        : <form action={leaveReview.bind(null, orderId)} style={{ display: 'grid', gap: 10 }}>
            <p className="dim" style={{ margin: 0 }}>How was dealing with {otherName}? It shows on their profile and helps other fans decide who to trust.</p>
            <div className="row" role="radiogroup" aria-label="Rating">
              <label className="rate"><input type="radio" name="rating" value="up" required /> 👍 Good deal</label>
              <label className="rate"><input type="radio" name="rating" value="down" /> 👎 Bad experience</label>
            </div>
            <label className="sr-only" htmlFor="review-body">Comment</label>
            <input className="inp" id="review-body" name="body" maxLength={280} placeholder="Fast, friendly, exactly as described" />
            <div><SubmitButton className="btn sm" pendingText="Posting…">Post review</SubmitButton></div>
          </form>}
      {theirs && <p style={{ margin: 0 }}>{otherName} gave you a {theirs.rating === 'up' ? 'thumbs up' : 'thumbs down'}{theirs.body ? `: “${theirs.body}”` : '.'}</p>}
    </section>
  );
}

/** Profile summary: counts plus the latest comments. */
export function ReviewList({ reviews, names, handles }: { reviews: Review[]; names: Record<string, string>; handles: Record<string, string> }) {
  if (!reviews.length) return null;
  const up = reviews.filter((r) => r.rating === 'up').length, down = reviews.length - up;
  return (
    <section style={{ display: 'grid', gap: 10 }}>
      <h2>Reviews · 👍 {up}{down ? ` · 👎 ${down}` : ''}</h2>
      <div className="list">{reviews.filter((r) => r.body).slice(0, 8).map((r) => (
        <div key={r.id} className="li"><div style={{ minWidth: 0 }}><div className="t">{r.rating === 'up' ? '👍' : '👎'} “{r.body}”</div>
          <div className="s">{handles[r.reviewer_id] ? <Link className="who" href={`/u/${handles[r.reviewer_id]}`}>{names[r.reviewer_id]}</Link> : 'A fan'} · {ago(r.created_at)}</div></div></div>))}</div>
    </section>
  );
}
