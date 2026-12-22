import Link from "next/link";
import { Icon } from "@/components/icons";
import type { Presence } from "@/lib/presence-rules";

// The top of an open chat: back to the list, then who it is with.
export function ChatHead({ face, title, detail, status, children }: { face: React.ReactNode; title: React.ReactNode; detail: string; status?: Presence; children?: React.ReactNode }) {
  return (
    <header className="convo-head">
      <Link className="chat-back" href="/messages" aria-label="Back to messages"><Icon name="back" size={24} /></Link>
      {face}
      <div className="grow">
        <h1>{title}</h1>
        <p className="small muted">{status?.seen && <span className={status.online ? "presence-text now" : "presence-text"}>{status.seen} · </span>}{detail}</p>
      </div>
      {children}
    </header>
  );
}
