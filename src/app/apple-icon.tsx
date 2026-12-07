import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0c0c0c' }}>
      <div style={{ width: 84, height: 84, background: '#f27d26', transform: 'rotate(45deg)' }} />
    </div>,
    size,
  );
}
