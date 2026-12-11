import { db } from '@/lib/supabase/server';
import { BannerClose } from '@/components/BannerClose';

/** Admin's message across the top for everyone, until its end time or until cleared. Each person can hide it. */
export async function SiteBanner() {
  const { data, error } = await (await db()).from('site_banner').select('text,link,ends_at,updated_at').eq('id', 1).maybeSingle();
  if (error || !data?.text || (data.ends_at && new Date(data.ends_at) < new Date())) return null;
  const id = String(new Date(data.updated_at).getTime());
  return (
    <BannerClose id={id}>
      <div className="sitebanner"><div className="wrap row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <span style={{ minWidth: 0 }}>{data.link ? <a href={data.link}>{data.text} →</a> : data.text}</span>
        <button type="button" className="sb-x" data-close aria-label="Hide this message">×</button>
      </div></div>
    </BannerClose>
  );
}
