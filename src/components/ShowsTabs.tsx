import Link from 'next/link';

/** Switch between the show listings and the band directory. */
export function ShowsTabs({ on }: { on: 'shows' | 'bands' }) {
  return (
    <nav className="tabs" aria-label="Shows and bands">
      <Link className={on === 'shows' ? 'on' : ''} aria-current={on === 'shows' ? 'page' : undefined} href="/shows">Shows &amp; cons</Link>
      <Link className={on === 'bands' ? 'on' : ''} aria-current={on === 'bands' ? 'page' : undefined} href="/bands">Bands</Link>
    </nav>
  );
}
