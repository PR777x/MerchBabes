import { ImageResponse } from 'next/og';

export const size = { width: 64, height: 64 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0c0c0c' }}>
      <div style={{ width: 30, height: 30, background: '#f27d26', transform: 'rotate(45deg)' }} />
    </div>,
    size,
  );
}
