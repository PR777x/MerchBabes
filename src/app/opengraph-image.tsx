import { ImageResponse } from 'next/og';

export const alt = 'MerchBabes: fans grab concert merch for fans';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** The picture shown when a MerchBabes link is shared in texts and group chats. */
export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 80, background: '#0c0c0c', color: '#f2f2f0', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 40, letterSpacing: 4 }}>
          <div style={{ width: 26, height: 26, background: '#f27d26', transform: 'rotate(45deg)' }} />MERCHBABES
        </div>
        <div style={{ fontSize: 92, fontWeight: 800, lineHeight: 1, marginTop: 40, textTransform: 'uppercase' }}>Can’t make the show?</div>
        <div style={{ fontSize: 92, fontWeight: 800, lineHeight: 1, color: '#f27d26', textTransform: 'uppercase' }}>A fan in the pit can.</div>
        <div style={{ fontSize: 34, marginTop: 36, color: 'rgba(242,242,240,.7)' }}>Tour dates, band pages, and fans grabbing merch for fans.</div>
      </div>
    ),
    size,
  );
}
