"use client";

import { useEffect } from "react";
import { reportFault } from "@/components/fault-reporter";

// Shown instead of a blank failure when a page cannot be prepared.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // With a digest, the server has already written it down.
  useEffect(() => { console.error(error); if (!error.digest) reportFault(error.message); }, [error]);
  return (
    <div className="card" style={{ textAlign: "center", margin: "32px auto", maxWidth: 460 }} role="alert">
      <h1>Something went wrong</h1>
      <p>Your work is safe. Check your connection and try again. If it keeps happening, tell the TIME office.</p>
      {error.digest && <p className="muted small">Reference: {error.digest}</p>}
      <button type="button" className="btn" onClick={reset}>Try again</button>
    </div>
  );
}
