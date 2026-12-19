import { ImageResponse } from 'next/og';
import { GLYPH_PATH } from '@/components/brand/glyph';

export const alt = 'Spurs Pay';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 40,
          background: '#0b6e6e',
        }}
      >
        <svg width="180" height="180" viewBox="0 0 512 512">
          <path
            d={GLYPH_PATH}
            fill="none"
            stroke="#fff"
            strokeWidth="44"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div style={{ fontSize: 96, fontWeight: 500, color: '#fff', letterSpacing: '-0.02em' }}>
          Spurs Pay
        </div>
      </div>
    ),
    size,
  );
}
