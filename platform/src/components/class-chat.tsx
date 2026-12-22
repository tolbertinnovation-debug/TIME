"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Attachment } from "@/components/attachment";
import { Avatar } from "@/components/avatar";
import { MediaButtons } from "@/components/media-compose";
import { Icon } from "@/components/icons";
import type { ChatItem, ChatResult } from "@/lib/chat-items";
import { CHAT_MAX, CHAT_TIME, dayKey, dayLabel, splitLinks } from "@/lib/chat-text";

// The words that differ between a class chat and the TIME Community.
export type RoomText = {
  // "the class", "everyone at TIME"
  audience: string;
  // "the lecturer", "the TIME office"
  moderator: string;
  welcome: string;
  welcomeText: string;
};

type Props = {
  // Where the room asks for new messages.
  feed: string;
  me: string;
  // Staff can still write while the room is paused.
  staff: boolean;
  moderate: boolean;
  // May post announcements, which notify everyone.
  announce?: boolean;
  initial: ChatItem[];
  initialLocked: boolean;
  serverNow: string;
  text: RoomText;
  send: (body: string, replyToId: string | null, announce?: boolean) => Promise<ChatResult>;
  remove: (messageId: string) => Promise<ChatResult>;
  pin: (messageId: string, pin: boolean) => Promise<ChatResult>;
  lock: (locked: boolean) => Promise<ChatResult>;
};

const POLL_MS = 4000;

function Text({ body }: { body: string }) {
  return <>{splitLinks(body).map((p, i) => p.href ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow">{p.text}</a> : <Fragment key={i}>{p.text}</Fragment>)}</>;
}

export function ChatRoom({ feed, me, staff, moderate, announce = false, initial, initialLocked, serverNow, text, send: sendAction, remove, pin, lock }: Props) {
  const [items, setItems] = useState<Map<string, ChatItem>>(() => new Map(initial.map((m) => [m.id, m])));
  const [locked, setLocked] = useState(initialLocked);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ChatItem | null>(null);
  const [asAnnouncement, setAsAnnouncement] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [offline, setOffline] = useState(false);
  const cursor = useRef(serverNow);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const atBottom = useRef(true);

  const list = useMemo(() => [...items.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [items]);
  const pinned = list.find((m) => m.pinned) ?? null;

  const toBottom = useCallback((smooth = true) => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setUnseen(0);
  }, []);

  // Ask for what changed since the last answer. A small overlap means nothing is missed between two asks.
  const poll = useCallback(async () => {
    try {
      const since = new Date(Date.parse(cursor.current) - 3000).toISOString();
      const res = await fetch(`${feed}?since=${encodeURIComponent(since)}`, { cache: "no-store" });
      if (res.status === 401 || res.status === 403) { setOffline(true); return; }
      if (!res.ok) throw new Error(String(res.status));
      const data: { messages: ChatItem[]; locked: boolean; now: string } = await res.json();
      cursor.current = data.now;
      setOffline(false);
      setLocked(data.locked);
      if (data.messages.length) {
        setItems((old) => {
          const next = new Map(old);
          let added = 0;
          for (const m of data.messages) { if (!next.has(m.id) && m.authorId !== me) added++; next.set(m.id, m); }
          if (added && !atBottom.current) setUnseen((n) => n + added);
          return next;
        });
      }
    } catch {
      setOffline(true);
    }
  }, [feed, me]);

  useEffect(() => {
    toBottom(false);
  }, [toBottom]);
  useEffect(() => { if (atBottom.current) toBottom(); }, [list.length, toBottom]);
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible") poll(); }, POLL_MS);
    const wake = () => { if (document.visibilityState === "visible") poll(); };
    document.addEventListener("visibilitychange", wake);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", wake); };
  }, [poll]);

  async function act(run: Promise<ChatResult>) {
    const result = await run;
    if ("error" in result) setProblem(result.error);
    else { setProblem(null); await poll(); }
    return result;
  }

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    atBottom.current = true;
    const result = await act(sendAction(text, asAnnouncement ? null : replyTo?.id ?? null, asAnnouncement));
    if ("ok" in result) { setDraft(""); setReplyTo(null); setAsAnnouncement(false); }
    setSending(false);
    input.current?.focus();
  }

  const jump = (id: string) => document.getElementById(`chat-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  const canWrite = staff || !locked;
  let lastDay = "";

  return (
    <div className="room">
      {pinned && (
        <div className="room-pin" role="note">
          <Icon name="pin" size={18} />
          <button type="button" className="room-pin-text" onClick={() => jump(pinned.id)}>
            <strong>{pinned.announcement ? `Announcement from ${pinned.author}` : `Pinned by ${text.moderator}`}</strong>
            <span>{pinned.body}</span>
          </button>
          {moderate && <button type="button" className="room-link" onClick={() => act(pin(pinned.id, false))}>Unpin</button>}
        </div>
      )}
      {moderate && (
        <label className="room-lock">
          <input type="checkbox" checked={locked} onChange={(e) => { const next = e.target.checked; setLocked(next); act(lock(next)).then((r) => { if ("error" in r) setLocked(!next); }); }} />
          <span><strong>Only staff can write</strong> <span className="muted">(for example during an exam)</span></span>
        </label>
      )}
      <div className="room-log" ref={log} role="log" aria-live="polite" aria-label="Chat messages"
        onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; if (atBottom.current) setUnseen(0); }}>
        {list.length === 0 && (
          <div className="room-empty">
            <Icon name="chat" size={34} />
            <p><strong>{text.welcome}</strong></p>
            <p className="muted small">{text.welcomeText}</p>
          </div>
        )}
        {list.map((m) => {
          const at = new Date(m.createdAt);
          const day = dayKey(at);
          const divider = day !== lastDay ? <div className="room-day" role="separator"><span>{dayLabel(at, new Date())}</span></div> : null;
          lastDay = day;
          const mine = m.authorId === me;
          return (
            <Fragment key={m.id}>
              {divider}
              <article id={`chat-${m.id}`} tabIndex={-1} className={`room-msg${mine ? " mine" : ""}${m.badge ? " staff" : ""}${m.pinned ? " pinned" : ""}${m.announcement && !m.hidden ? " announce" : ""}`}>
                {!mine && (m.authorId
                  ? <Link className="room-face" href={`/people/${m.authorId}`} tabIndex={-1} aria-hidden="true"><Avatar name={m.author} photo={m.photo} size={34} /></Link>
                  : <span className="room-face" aria-hidden="true"><Avatar name={m.author} size={34} /></span>)}
                <div className="room-bubble">
                  {m.announcement && !m.hidden && <p className="room-announce"><Icon name="megaphone" size={16} />Announcement</p>}
                  {!mine && <p className="room-who">{m.authorId ? <Link href={`/people/${m.authorId}`}>{m.author}</Link> : m.author}{m.badge && <span className="room-badge">{m.badge}</span>}</p>}
                  {m.hidden ? <p className="room-removed">This message was removed.</p> : (
                    <>
                      {m.replyTo && <button type="button" className="room-quote" onClick={() => jump(m.replyTo!.id)}><strong>{m.replyTo.author}</strong><span>{m.replyTo.body}</span></button>}
                      {m.file ? <Attachment file={m.file} /> : <p className="room-text"><Text body={m.body} /></p>}
                    </>
                  )}
                  <p className="room-meta">
                    <time dateTime={m.createdAt}>{CHAT_TIME.format(at)}</time>
                    {m.pinned && <span className="room-pinned"><Icon name="pin" size={12} />Pinned</span>}
                  </p>
                  {!m.hidden && (
                    <div className="room-tools">
                      {canWrite && <button type="button" onClick={() => { setReplyTo(m); setAsAnnouncement(false); input.current?.focus(); }}>Reply</button>}
                      {moderate && <button type="button" onClick={() => act(pin(m.id, !m.pinned))}>{m.pinned ? "Unpin" : "Pin"}</button>}
                      {(mine || moderate) && <button type="button" onClick={() => { if (confirm("Remove this message for everyone?")) act(remove(m.id)); }}>Remove</button>}
                      {!mine && m.authorId && <Link href={`/people/${m.authorId}?report=${m.id}#report`}>Report</Link>}
                    </div>
                  )}
                </div>
              </article>
            </Fragment>
          );
        })}
      </div>
      {unseen > 0 && <button type="button" className="room-new" onClick={() => toBottom()}>{unseen} new {unseen === 1 ? "message" : "messages"} ↓</button>}
      {offline && <p className="room-status" role="status">Reconnecting… New messages will appear when the connection is back.</p>}
      {problem && <p className="notice error" role="alert">{problem}</p>}
      {canWrite ? (
        <form className="room-compose" onSubmit={(e) => { e.preventDefault(); send(); }}>
          {replyTo && (
            <div className="room-replying">
              <span><strong>Replying to {replyTo.author}</strong><span>{replyTo.body}</span></span>
              <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel the reply"><Icon name="close" size={16} /></button>
            </div>
          )}
          <div className="room-row">
            {!asAnnouncement && (
              <MediaButtons
                where={{ target: feed === "/api/community" ? "community" : "class", to: feed.split("/").pop(), replyTo: replyTo?.id }}
                onSent={() => { atBottom.current = true; setReplyTo(null); void poll(); }}
              />
            )}
            <label className="skip" htmlFor="chat-input">{asAnnouncement ? "Your announcement" : `Message ${text.audience}`}</label>
            <textarea id="chat-input" ref={input} rows={1} maxLength={CHAT_MAX} value={draft} placeholder={asAnnouncement ? "Write the announcement" : locked && !staff ? "Only staff can write just now" : "Message…"}
              onChange={(e) => { setDraft(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`; }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <button className="send" type="submit" title={asAnnouncement ? "Announce" : "Send"} disabled={sending || !draft.trim()}><Icon name="send" size={20} /><span className="skip">{asAnnouncement ? "Announce" : "Send"}</span></button>
          </div>
          {announce && (
            <label className="check room-announce-pick">
              <input type="checkbox" checked={asAnnouncement} onChange={(e) => { setAsAnnouncement(e.target.checked); if (e.target.checked) setReplyTo(null); }} />
              <span><strong>Post as an announcement.</strong> It is pinned at the top and everyone gets a notification.</span>
            </label>
          )}
        </form>
      ) : (
        <p className="notice info room-closed" role="status">{text.moderator[0].toUpperCase() + text.moderator.slice(1)} paused the chat. Only staff can write just now.</p>
      )}
    </div>
  );
}
