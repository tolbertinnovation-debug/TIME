import Link from "next/link";
import { Icon } from "@/components/icons";

// The top of an open chat: back to the list, then who it is with.
export function ChatHead({ face, title, detail, children }: { face: React.ReactNode; title: React.ReactNode; detail: string; children?: React.ReactNode }) {
  return (
    <header className="convo-head">
      <Link className="chat-back" href="/messages" aria-label="Back to messages"><Icon name="back" size={24} /></Link>
      {face}
      <div className="grow">
        <h1>{title}</h1>
        <p className="small muted">{detail}</p>
      </div>
      {children}
    </header>
  );
}
