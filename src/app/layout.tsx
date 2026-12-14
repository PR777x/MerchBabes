import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Bebas_Neue, Inter, JetBrains_Mono } from 'next/font/google';
import { currentUser, db } from '@/lib/supabase/server';
import { isDefaultHandle } from '@/lib/format';
import { Avatar } from '@/components/ui';
import { paymentsOn } from '@/lib/settings';
import { adultConfirmed } from '@/lib/going';
import './globals.css';

const display = Bebas_Neue({ weight: '400', subsets: ['latin'], variable: '--font-display' });
const body = Inter({ subsets: ['latin'], variable: '--font-body' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'MerchBabes',
  description: 'Can’t make the show? Fans at the show grab tour merch for fans who can’t. Tour dates, band pages and merch wants in one place.',
};

export const viewport: Viewport = { themeColor: '#0c0c0c' };

import { Beacon } from '@/components/Beacon';
import { ErrorCatcher } from '@/components/ErrorCatcher';
import { SiteBanner } from '@/components/SiteBanner';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [user, pay] = await Promise.all([currentUser(), paymentsOn()]);
  const s = user ? await db() : null;
  const [{ data: me }, unread, adult] = s && user ? await Promise.all([
    s.from('profiles').select('handle,display_name,avatar_url').eq('id', user.id).maybeSingle(),
    s.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null).then((r) => (r.error ? 0 : r.count ?? 0)),
    adultConfirmed(s),
  ]) : [{ data: null }, 0, true];
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="top"><div className="wrap">
          <Link className="logo" href="/"><i />MERCHBABES</Link>
          <Link className="btn sm cta-top" href="/wants/new">Post a want</Link>
          <nav className="links" aria-label="Main">
            <Link href="/">Board</Link>
            <Link href="/shows">Shows</Link>
            {user && <Link href="/orders">Deals</Link>}
            {user && <Link className="bell" href="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3a6 6 0 0 0-6 6v3.6L4.3 15.4A1 1 0 0 0 5.1 17h13.8a1 1 0 0 0 .8-1.6L18 12.6V9a6 6 0 0 0-6-6Zm0 19a2.5 2.5 0 0 0 2.4-2h-4.8A2.5 2.5 0 0 0 12 22Z" fill="currentColor" /></svg>
              {unread > 0 && <b className="badge">{unread > 99 ? '99+' : unread}</b>}
            </Link>}
            {user
              ? <Link className="me-chip" href="/me" aria-label="My Pass: profile, settings and sign out"><Avatar url={me?.avatar_url} name={me?.display_name || me?.handle || 'Me'} size={30} /></Link>
              : <Link href="/login">Sign in</Link>}
          </nav>
        </div></header>
        {me && !isDefaultHandle(me.handle) && !adult && <div className="nudge"><div className="wrap row" style={{ justifyContent: 'space-between' }}><span>MerchBabes is for people 18 and older. Confirm it once to keep posting and dealing.</span><Link className="btn sm" href="/welcome">Confirm</Link></div></div>}
        {me && isDefaultHandle(me.handle) && <div className="nudge"><div className="wrap row" style={{ justifyContent: 'space-between' }}><span>Pick a handle and name so people know who they’re trading with.</span><Link className="btn sm" href="/welcome">Finish your profile</Link></div></div>}
        <SiteBanner />
        <main id="main">{children}</main>
        <Beacon />
        <ErrorCatcher />
        <footer className="foot"><div className="wrap row" style={{ justifyContent: 'space-between' }}>
          <span>MerchBabes · fans grab merch for fans.{pay ? ' Payment is held until the fan confirms it arrived.' : ' Beta: deals are arranged directly between fans.'}</span>
          <nav className="row" aria-label="Legal"><Link href="/rules">House rules</Link><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link></nav>
        </div></footer>
      </body>
    </html>
  );
}
