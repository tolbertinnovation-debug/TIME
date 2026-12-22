import Image from "next/image";

// The sign-in and sign-up pages: a short welcome beside the form (above it on a phone).
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-shell">
      <section className="auth-intro" aria-labelledby="auth-intro-h">
        <span className="auth-logo"><Image src="/logo.png" alt="" width={64} height={64} priority /></span>
        <p className="eyebrow">TIME Inc. · Liberia</p>
        <h2 id="auth-intro-h">Learn, practise and qualify, wherever you are.</h2>
        <ul className="auth-points">
          <li><strong>Your classes in one place.</strong> Lessons, live sessions, assessments and results.</li>
          <li><strong>Study with little data.</strong> Save lessons on your phone and read them offline.</li>
          <li><strong>Fees and certificates.</strong> Pay by Mobile Money or bank, then request your certificate when you finish.</li>
        </ul>
        <p className="auth-back"><a href="https://www.timeliberia.org/">‹ Back to the TIME Inc. website</a></p>
      </section>
      {children}
    </div>
  );
}
