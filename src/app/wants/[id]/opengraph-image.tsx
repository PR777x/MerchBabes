import { publicDb } from '@/lib/supabase/public';
import { listingCard, OG_SIZE } from '@/lib/og';
import { usd, fmtDate } from '@/lib/format';

export const alt = 'A want on MerchBabes';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: { id: string } | Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: w } = await publicDb().from('wants').select('artist,item,max_cents,show_name,city,show_date').eq('id', id).maybeSingle();
  return listingCard({
    kicker: 'WANTED', artist: w?.artist ?? 'MerchBabes', item: w?.item ?? 'Fans grab concert merch for fans',
    price: w?.max_cents ? `up to ${usd(w.max_cents)}` : 'Open bounty',
    meta: [w?.show_name, w?.city, w?.show_date ? fmtDate(w.show_date) : ''].filter(Boolean).join(' · '),
  });
}
