import Link from 'next/link';

/** Profile / Edit / Settings switcher shown to the owner on My Pass. */
export function MeTabs({ on, admin }: { on: 'profile' | 'edit' | 'settings'; admin?: boolean }) {
  const tab = (key: typeof on, href: string, label: string) => (
    <Link className={on === key ? 'on' : ''} aria-current={on === key ? 'page' : undefined} href={href}>{label}</Link>
  );
  return (
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <nav className="tabs" aria-label="My Pass">
        {tab('profile', '/me', 'Profile')}
        {tab('edit', '/me/edit', 'Edit')}
        {tab('settings', '/me/settings', 'Settings')}
      </nav>
      <div className="row" style={{ gap: 6 }}>
        <Link className="btn ghost sm" href="/people">People</Link>
        <Link className="btn ghost sm" href="/orders">My orders</Link>
        {admin && <Link className="btn ghost sm" href="/admin">Admin</Link>}
      </div>
    </div>
  );
}
