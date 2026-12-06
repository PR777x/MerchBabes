'use client';
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return <div className="wrap page"><h1>Something broke</h1><p className="dim">Try again. If it keeps happening, tell the board admin.</p><button className="btn" onClick={reset}>Try again</button></div>;
}
