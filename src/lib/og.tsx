import { ImageResponse } from 'next/og';

export const OG_SIZE = { width: 1200, height: 630 };

/** The link-preview card shown when a listing is shared in texts and group chats. */
export function listingCard(o: { kicker: string; artist: string; item: string; price: string; meta: string }) {
  const big = o.artist.length > 22 ? 72 : o.artist.length > 14 ? 92 : 112;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 70, background: '#0c0c0c', color: '#f2f2f0', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 34, letterSpacing: 4 }}>
          <div style={{ width: 22, height: 22, background: '#f27d26', transform: 'rotate(45deg)' }} />
          <div style={{ display: 'flex' }}>MERCHBABES</div>
          <div style={{ display: 'flex', marginLeft: 24, padding: '6px 14px', border: '3px solid #f27d26', color: '#f27d26', fontSize: 26 }}>{o.kicker}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: big, fontWeight: 800, lineHeight: 1, textTransform: 'uppercase' }}>{o.artist.slice(0, 40)}</div>
          <div style={{ display: 'flex', fontSize: 46, marginTop: 18, color: 'rgba(242,242,240,.85)' }}>{o.item.slice(0, 60)}</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', fontSize: 30, color: 'rgba(242,242,240,.6)' }}>{o.meta.slice(0, 60)}</div>
          <div style={{ display: 'flex', fontSize: 64, fontWeight: 800, color: '#f27d26' }}>{o.price}</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
