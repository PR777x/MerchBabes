import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Bebas_Neue, Inter, JetBrains_Mono } from 'next/font/google';
import { currentUser, db } from '@/lib/supabase/server';
import { isDefaultHandle } from '@/lib/format';
import { isAdmin } from '@/lib/supabase/admin';
import { signOut } from '@/app/actions/auth';
import './globals.css';

const display = Bebas_Neue({ weight: '400', subsets: ['latin'], variable: '--font-display' });
const body = Inter({ subsets: ['latin'], variable: '--font-body' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'MerchBabes',
  description: 'Fans grab concert merch for fans. Payment is held until it’s in your hands.',
};

export const viewport: Viewport = { themeColor: '#0c0c0c' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const adminUser = user ? await isAdmin(user.id) : false;
  const { data: me } = user ? await (await db()).from('profiles').select('handle').eq('id', user.id).maybeSingle() : { data: null };
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="top"><div className="wrap">
          <Link className="logo" href="/"><i />MERCHBABES</Link>
          <Link className="btn sm cta-top" href="/wants/new">Post a want</Link>
          <nav className="links" aria-label="Main">
            <Link href="/">The Board</Link>
            {user && <Link href="/orders">Orders</Link>}
            {user && <Link href="/me">My Pass</Link>}
            {adminUser && <Link href="/admin">Admin</Link>}
            {user
              ? <form action={signOut}><button type="submit">Sign out</button></form>
              : <Link href="/login">Sign in</Link>}
          </nav>
        </div></header>
        {me && isDefaultHandle(me.handle) && <div className="nudge"><div className="wrap row" style={{ justifyContent: 'space-between' }}><span>Pick a handle and name so people know who they’re trading with.</span><Link className="btn sm" href="/welcome">Finish your profile</Link></div></div>}
        <main id="main">{children}</main>
        <footer className="foot"><div className="wrap row" style={{ justifyContent: 'space-between' }}>
          <span>MerchBabes · fans grab merch for fans. Payment is held until the fan confirms it arrived.</span>
          <nav className="row" aria-label="Legal"><Link href="/rules">House rules</Link><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link></nav>
        </div></footer>
      </body>
    </html>
  );
}
