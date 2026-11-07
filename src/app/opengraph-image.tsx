import { ImageResponse } from 'next/og';

export const alt = 'Assetta: every unit, every tenant, every kwacha';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** The preview shown when assetta.site is shared on WhatsApp or social media. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: 88,
          background: '#00144A',
          color: 'white',
        }}
      >
        <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, letterSpacing: 6 }}>
          <span style={{ color: '#F97420' }}>A</span>
          <span>SSETTA</span>
        </div>
        <div style={{ display: 'flex', marginTop: 48, fontSize: 76, fontWeight: 700, lineHeight: 1.1, maxWidth: 960 }}>
          Every unit. Every tenant. Every kwacha.
        </div>
        <div style={{ display: 'flex', marginTop: 32, fontSize: 32, color: '#C9D2E8' }}>
          The flagship platform for Zambian property portfolios
        </div>
      </div>
    ),
    size
  );
}
