import Link from 'next/link';
export default function NotFound() {
  return <div className="wrap page"><h1>Not found</h1><p className="dim">It may have been removed, or you don’t have access.</p><Link className="btn" href="/">Back to the board</Link></div>;
}
