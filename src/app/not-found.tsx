import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="wrap page" style={{ maxWidth: 640 }}>
      <span className="mono" style={{ color: 'var(--ember)' }}>404 · wrong door</span>
      <h1>Not found</h1>
      <p className="dim" style={{ margin: 0 }}>That page may have been removed, or the link is wrong. If it was a listing, it may have been fulfilled or taken down.</p>
      <div className="row"><Link className="btn" href="/">Back to the board</Link><Link className="btn ghost" href="/wants/new">Post a want</Link></div>
    </div>
  );
}
