import type { ReactNode } from "react";

// A page's opening line: one short sentence, with the longer explanation one tap away.
export function Intro({ children, more }: { children: ReactNode; more?: ReactNode }) {
  return (
    <div className="intro">
      <p className="muted">{children}</p>
      {more && (
        <details className="intro-more">
          <summary>How this works</summary>
          <p className="small muted">{more}</p>
        </details>
      )}
    </div>
  );
}
