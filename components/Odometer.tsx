/** A price whose digits roll to their new value. Screen readers get the plain number. */
export default function Odometer({ value }: { value: string }) {
  const chars = [...value];
  return (
    <span className="odo">
      <span className="sr">{value}</span>
      <span aria-hidden="true">
        {chars.map((c, i) =>
          /\d/.test(c) ? (
            // Keyed from the right, so a longer number does not restart every digit.
            <span key={chars.length - i} className="odo-digit">
              <span style={{ transform: `translateY(${-Number(c)}0%)` }}>
                {'0123456789'.split('').map((d) => <i key={d}>{d}</i>)}
              </span>
            </span>
          ) : (
            <span key={chars.length - i}>{c}</span>
          ),
        )}
      </span>
    </span>
  );
}
