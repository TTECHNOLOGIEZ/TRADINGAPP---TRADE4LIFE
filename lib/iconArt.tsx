/** The three-candle mark, drawn with boxes so it can be rendered to PNG. */
export function iconArt(size: number) {
  const u = size / 64;
  const candle = (x: number, y: number, h: number, color: string) => (
    <div style={{ position: 'absolute', left: x * u, top: y * u, width: 10 * u, height: h * u, borderRadius: 2 * u, background: color }} />
  );
  return (
    <div style={{ display: 'flex', width: '100%', height: '100%', background: '#0a1411', position: 'relative' }}>
      {candle(11, 30, 18, '#4fc3a1')}
      {candle(27, 22, 18, '#ef7d68')}
      {candle(43, 14, 20, '#d0a752')}
    </div>
  );
}
