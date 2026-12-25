'use client';
import Link from 'next/link';
import { useEffect } from 'react';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <section className="hero" role="alert">
      <h1>This page hit a problem</h1>
      <p>Your journal and scorecard are stored in this browser and are not affected.</p>
      <div className="actions">
        <button onClick={reset}>Try again</button>
        <Link className="button ghost" href="/">Back to the desk</Link>
      </div>
    </section>
  );
}
