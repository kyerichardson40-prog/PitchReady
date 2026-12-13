import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { BRAND_MARK_PNG } from '../lib/content/brand-mark.ts';

export const alt = 'PitchReady — Practise the pitch before the real one.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const dynamic = 'force-static';

const ink = '#152f39';
const stamp = '#bd4329';

export default async function Image() {
  // The Open Graph renderer needs WOFF rather than the web UI's WOFF2.
  const serif = await readFile(join(process.cwd(), 'app/fraunces-share.woff'));
  return new ImageResponse(
    <div style={{ display: 'flex', width: '100%', height: '100%', flexDirection: 'column', background: '#f8f5eb', color: ink, padding: '54px 74px' }}>
      <div style={{ display: 'flex', alignItems: 'center', paddingBottom: 26, borderBottom: '2px solid #152f39' }}>
        <img src={BRAND_MARK_PNG} width={84} height={68} alt="" />
        <div style={{ fontSize: 54, fontWeight: 700, letterSpacing: -2, marginLeft: 16 }}>PitchReady</div>
        <div style={{ display: 'flex', marginLeft: 'auto', alignItems: 'center', gap: 9 }}>
          {[18, 36, 64, 24, 48, 72, 30, 14].map((height) => (
            <div key={height} style={{ height, width: 9, background: stamp, borderRadius: 6 }} />
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', fontFamily: 'Fraunces', fontSize: 116, letterSpacing: -5, lineHeight: 1.05, marginTop: 37 }}>
        <div style={{ display: 'flex' }}>Practise the <span style={{ marginLeft: 23 }}>pitch</span></div>
        <div>before the real one.</div>
        <svg width="300" height="26" viewBox="0 0 300 26" style={{ position: 'absolute', left: 625, top: 113 }}>
          <path fill="#df5637" d="M1 17 Q114 -4 292 7 L299 13 Q150 6 16 24 L1 21 Z M89 20 Q202 9 277 16 L268 20 Q210 15 89 24 Z" />
        </svg>
      </div>
      <div style={{ fontSize: 40, color: '#126352', marginTop: 'auto', letterSpacing: -1 }}>An AI customer. Feedback that quotes you.</div>
    </div>,
    { ...size, fonts: [{ name: 'Fraunces', data: serif, weight: 600, style: 'normal' }] },
  );
}
