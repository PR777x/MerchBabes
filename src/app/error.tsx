'use client';
import Link from 'next/link';

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="wrap page" style={{ maxWidth: 640 }}>
      <span className="mono" style={{ color: 'var(--rose)' }}>Feedback squeal</span>
      <h1>Something broke</h1>
      <p className="dim" style={{ margin: 0 }}>Try again. If it keeps happening, report it to the board admin with what you were doing.</p>
      <div className="row"><button className="btn" onClick={reset}>Try again</button><Link className="btn ghost" href="/">Back to the board</Link></div>
    </div>
  );
}
