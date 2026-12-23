import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card" style={{ textAlign: "center", margin: "32px auto", maxWidth: 460 }}>
      <h1>Page not found</h1>
      <p>That page does not exist, or is no longer there.</p>
      <Link className="btn" href="/dashboard">Go to Home</Link>
    </div>
  );
}
