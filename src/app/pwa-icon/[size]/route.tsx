import { ImageResponse } from 'next/og';

/** Home-screen icons for the web app manifest: /pwa-icon/192 and /pwa-icon/512. */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const n = (await params).size === '512' ? 512 : 192;
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0c0c0c' }}>
      <div style={{ width: Math.round(n * 0.42), height: Math.round(n * 0.42), background: '#f27d26', transform: 'rotate(45deg)' }} />
    </div>,
    { width: n, height: n },
  );
}
