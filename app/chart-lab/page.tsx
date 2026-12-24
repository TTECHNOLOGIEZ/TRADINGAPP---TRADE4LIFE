'use client';
import { useEffect, useState } from 'react';
import { Verdict, useAnalysis } from '@/components/Analyse';

/** Re-encodes in the browser: smaller upload, and photo metadata is stripped. */
async function shrink(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export default function ChartLab() {
  const [image, setImage] = useState('');
  const [symbol, setSymbol] = useState('');
  const [question, setQuestion] = useState('');
  const [bad, setBad] = useState('');
  const { result, busy, run, status } = useAnalysis();

  async function load(file?: Blob | null) {
    if (!file) return;
    setBad('');
    try {
      if (!file.type.startsWith('image/')) throw new Error();
      setImage(await shrink(file));
    } catch {
      setBad('That file could not be read as an image.');
    }
  }

  useEffect(() => {
    const paste = (e: ClipboardEvent) => load(e.clipboardData?.files[0]);
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, []);

  return (
    <>
      <div className="title">
        <div>
          <h1>Chart Lab</h1>
          <p className="muted">Upload a chart screenshot. The read is checked against live data when the market can be identified.</p>
        </div>
      </div>
      <div className="grid">
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            run({ image, symbol, question });
          }}
        >
          <label className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]); }}>
            {image ? <img src={image} alt="Your chart" /> : <span>Drop, paste or choose a screenshot</span>}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => load(e.target.files?.[0])} />
          </label>
          {bad && <p className="alert">{bad}</p>}
          <label>Symbol (optional, helps accuracy)<input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="BTC, AAPL, EURUSD" /></label>
          <label>Your question (optional)<textarea rows={3} maxLength={400} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Is this breakout holding?" /></label>
          <button disabled={!image || busy}>Analyse chart</button>
          <p className="note">The image is sent to an AI provider for this analysis. Crop out balances and account details first.</p>
        </form>
        <section className="panel">
          <h2>Read</h2>
          {status}
          {result ? <Verdict result={result} /> : !busy && <p className="note">Your analysis will appear here.</p>}
        </section>
      </div>
    </>
  );
}
