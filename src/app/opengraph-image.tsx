import { ImageResponse } from 'next/og';

export const alt = 'TESSEL — Browser-Native 3D Modeling, BYOK AI & Model Store';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#09090b',
          padding: '64px 72px',
          border: '1px solid #27272a',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Top Row: Geometric Brand Mark + Tag */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <svg width="44" height="44" viewBox="0 0 64 64" fill="none">
              <rect width="64" height="64" rx="14" fill="#111114" />
              <rect x="1.5" y="1.5" width="61" height="61" rx="12.5" stroke="#27272A" strokeWidth="2.5" />
              <path
                d="M32 11L50 21.5V42.5L32 53L14 42.5V21.5L32 11Z"
                stroke="#F4F4F5"
                strokeWidth="2.6"
              />
              <path d="M32 32V53" stroke="#F4F4F5" strokeWidth="2.6" />
              <path d="M32 32L50 21.5" stroke="#E8833A" strokeWidth="2.6" />
              <path d="M32 32L14 21.5" stroke="#F4F4F5" strokeWidth="2.6" />
              <circle cx="32" cy="32" r="3.5" fill="#E8833A" />
            </svg>
            <span
              style={{
                color: '#f4f4f5',
                fontSize: 26,
                fontWeight: 700,
                letterSpacing: '0.18em',
              }}
            >
              TESSEL
            </span>
          </div>

          <span
            style={{
              color: '#e8833a',
              fontSize: 16,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
            }}
          >
            WEBGL 2 // BYOK AI // MODEL STORE
          </span>
        </div>

        {/* Center Headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '940px' }}>
          <div
            style={{
              color: '#ffffff',
              fontSize: 64,
              fontWeight: 700,
              lineHeight: 1.06,
              letterSpacing: '-0.03em',
            }}
          >
            Sculpt, Boolean, and ship 3D directly in the browser.
          </div>
          <div style={{ color: '#a1a1aa', fontSize: 24, lineHeight: 1.4 }}>
            BVH sculpting, CSG solids, PBR shaders, AES-256-GCM BYOK AI, cloud Proposals, and
            one-click GLB / STL / OBJ export.
          </div>
        </div>

        {/* Bottom Spec Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '32px',
            borderTop: '1px solid #27272a',
            paddingTop: '24px',
            color: '#71717a',
            fontSize: 16,
            letterSpacing: '0.12em',
          }}
        >
          <span>24 VALIDATED AI TOOLS</span>
          <span>•</span>
          <span>COPY-ON-WRITE PROPOSALS</span>
          <span>•</span>
          <span>CC0 / CC-BY MODEL STORE</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
