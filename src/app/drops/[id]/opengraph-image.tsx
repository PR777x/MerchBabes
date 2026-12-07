import { publicDb } from '@/lib/supabase/public';
import { listingCard, OG_SIZE } from '@/lib/og';
import { usd, fmtDate } from '@/lib/format';

export const alt = 'A hero drop on MerchBabes';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: { id: string } | Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: d } = await publicDb().from('drops').select('artist,item,price_cents,show_name,city,show_date,availability').eq('id', id).maybeSingle();
  return listingCard({
    kicker: d?.availability === 'in_hand' ? 'IN HAND' : 'HERO DROP', artist: d?.artist ?? 'MerchBabes', item: d?.item ?? 'Fans grab concert merch for fans',
    price: d ? usd(d.price_cents) : '',
    meta: [d?.show_name, d?.city, d?.show_date ? fmtDate(d.show_date) : ''].filter(Boolean).join(' · '),
  });
}
