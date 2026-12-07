import { publicDb } from '@/lib/supabase/public';
import { listingCard, OG_SIZE } from '@/lib/og';
import { KINDS, dateRange } from '@/lib/shows';

export const alt = 'A show on MerchBabes';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: { id: string } | Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: e } = await publicDb().from('shows').select('kind,name,lineup,starts_on,ends_on,venue,city,going_count').eq('id', id).neq('status', 'removed').maybeSingle();
  return listingCard({
    kicker: (KINDS[e?.kind ?? 'concert'] ?? 'SHOW').toUpperCase(), artist: e?.name ?? 'MerchBabes', item: e ? `${e.venue} · ${e.city}` : 'Shows & cons',
    price: e ? dateRange(e) : '', meta: e ? [e.lineup?.slice(0, 4).join(', '), `${e.going_count} going`].filter(Boolean).join(' · ') : '',
  });
}
