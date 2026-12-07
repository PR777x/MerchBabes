import { currentUser, db } from '@/lib/supabase/server';
import { TIERS, RepMeter, tierOf } from '@/components/ui';

export const metadata = { title: 'Reputation · MerchBabes' };

export default async function Reputation() {
  const user = await currentUser();
  const { data: r } = user ? await (await db()).from('reputation').select('hero_points,fan_points').eq('id', user.id).maybeSingle() : { data: null };
  const mine = r ? tierOf(r.hero_points + r.fan_points).index : -1;
  return (
    <div className="wrap page" style={{ maxWidth: 820 }}>
      <h1>Reputation</h1>
      <p className="dim" style={{ margin: 0, maxWidth: '65ch' }}>Points come only from completed deals that the fan confirmed: <b style={{ color: 'var(--fg)' }}>+3</b> to the hero who delivered and <b style={{ color: 'var(--fg)' }}>+2</b> to the fan. Nobody can award themselves points.</p>
      {r && <RepMeter hero={r.hero_points} fan={r.fan_points} />}
      <div className="tiers">{TIERS.map((t, i) => (
        <div key={t.name} className={i === mine ? 'cur' : ''}>
          <span className="rep" style={{ color: t.color }}>◆ {t.name}</span><span className="dim" style={{ fontSize: 14 }}>{t.perk}</span><span className="mono faint">{t.min}+</span>
        </div>))}</div>
    </div>
  );
}
