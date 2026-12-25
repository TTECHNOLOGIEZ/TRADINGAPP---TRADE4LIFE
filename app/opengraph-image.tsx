import { ImageResponse } from 'next/og';

export const alt = 'Trade4Life. Read the market. Keep score.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraph() {
  return new ImageResponse(
    (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', padding: 80, background: '#0a1411', color: '#f0eadb' }}>
        <div style={{ display: 'flex', fontSize: 40 }}>
          Trade<span style={{ color: '#d0a752' }}>4</span>Life
        </div>
        <div style={{ display: 'flex', fontSize: 84, lineHeight: 1.1 }}>Read the market. Keep score.</div>
        <div style={{ display: 'flex', fontSize: 28, color: '#93a89e' }}>Education and paper trading only. Not financial advice.</div>
      </div>
    ),
    size,
  );
}
