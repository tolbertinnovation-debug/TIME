// A photo as social apps show it: a green dot while its person is active, or a small "12m" for
// someone who left within the hour.
export function Online({ online, seen, children }: { online?: boolean; seen?: string; children: React.ReactNode }) {
  const minutes = !online && seen ? /(\d+)m ago/.exec(seen)?.[1] : undefined;
  return (
    <span className="presence">
      {children}
      {online && <span className="presence-dot"><span className="skip">Active now</span></span>}
      {minutes && <span className="presence-ago" aria-hidden="true">{minutes}m</span>}
    </span>
  );
}
