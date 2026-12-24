import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="hero">
      <h1>No such market or page</h1>
      <p>Try a symbol such as BTC, AAPL or EURUSD in the search box.</p>
      <Link className="button" href="/">Back to the desk</Link>
    </section>
  );
}
