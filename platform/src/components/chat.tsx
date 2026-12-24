"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { editMessageAction, replyAction } from "@/app/message-actions";
import { Avatar } from "@/components/avatar";
import { Attachment } from "@/components/attachment";
import { Icon } from "@/components/icons";
import { useGrow } from "@/components/grow";
import { MediaButtons } from "@/components/media-compose";
import type { ChatFileRef } from "@/lib/chat-media";
import { clock, dayLabel } from "@/lib/chat-format";
import { discard, flush, newId, OUTBOX_EVENT, queue, retry, SENT_EVENT, TRIED_EVENT, waiting, type Waiting } from "@/lib/outbox";

export type ChatMessage = { id: string; mine: boolean; authorId: string | null; author: string; photo: string | null; body: string; edited: boolean; canEdit: boolean; file: ChatFileRef | null; day: string; time: string };

// An open chat: the messages, like a phone's messaging app, and the box to write in. A message
// shows the moment it is sent; with no connection it waits and goes when the connection is back.
export function Chat({ userId, conversationId, toUserId, group, blocked, messages, max }: {
  userId: string; conversationId?: string; toUserId?: string; group: boolean; blocked: boolean; messages: ChatMessage[]; max: number;
}) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  // The message being corrected, and what was half written before that.
  const [editing, setEditing] = useState<{ id: string; body: string; before: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useGrow(field, text, 140);
  const [queued, setQueued] = useState<Waiting[]>([]);
  // Sent a moment ago and not yet in the list from the server.
  const [sent, setSent] = useState<Waiting[]>([]);
  // The last try could not get through.
  const [stuck, setStuck] = useState(false);

  const mineHere = useCallback((w: Waiting) => (conversationId ? w.conversationId === conversationId : w.toUserId === toUserId), [conversationId, toUserId]);
  const arrived = new Set(messages.map((m) => m.id));
  const pending = [...sent, ...queued.filter((w) => !sent.some((s) => s.clientId === w.clientId))].filter((w) => !arrived.has(`m_${userId}_${w.clientId}`));

  useEffect(() => {
    const read = () => setQueued(waiting(userId).filter(mineHere));
    const done = (e: Event) => {
      const w = (e as CustomEvent<Waiting>).detail;
      if (conversationId ? w.conversationId !== conversationId : w.toUserId !== toUserId) return;
      // The first message to someone makes the conversation: move to it.
      if (!conversationId) router.replace(`/messages/${w.conversationId}#latest`);
      else { setSent((list) => [...list, w]); router.refresh(); }
    };
    read();
    const tried = (e: Event) => setStuck((e as CustomEvent<boolean>).detail);
    window.addEventListener(TRIED_EVENT, tried);
    void flush(userId);
    window.addEventListener(OUTBOX_EVENT, read);
    window.addEventListener(SENT_EVENT, done);
    return () => { window.removeEventListener(OUTBOX_EVENT, read); window.removeEventListener(SENT_EVENT, done); window.removeEventListener(TRIED_EVENT, tried); };
  }, [userId, conversationId, toUserId, mineHere, router]);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [messages.length, pending.length]);

  useEffect(() => {
    // The first refresh updates the unread counts in the menu; then it looks for new messages while in view.
    router.refresh();
    const timer = setInterval(() => { if (document.visibilityState === "visible" && navigator.onLine) router.refresh(); }, 7_000);
    return () => clearInterval(timer);
  }, [router]);

  function stopEditing() {
    setText(editing?.before ?? "");
    setEditing(null);
    setProblem(null);
  }

  async function save(id: string, body: string) {
    if (saving) return;
    setSaving(true);
    try {
      const result = await editMessageAction(id, body);
      if ("error" in result) setProblem(result.error);
      else { stopEditing(); router.refresh(); }
    } catch {
      setProblem("Your change was not saved. Check your connection and try again.");
    }
    setSaving(false);
    field.current?.focus();
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    if (editing) { void save(editing.id, body); return; }
    queue({ clientId: newId(), userId, conversationId, toUserId, body, at: new Date().toISOString() });
    setText("");
    field.current?.focus();
    void flush(userId);
  }

  // Enter sends on a computer; on a phone the keyboard's Enter starts a new line.
  function keys(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape" && editing) stopEditing();
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) send(e);
  }

  let day = "";
  return (
    <>
      <div className="thread" ref={box} role="log" aria-live="polite" aria-label="Messages">
        {messages.length === 0 && pending.length === 0 && <p className="thread-empty muted">No messages yet. Say hello.</p>}
        {messages.map((m, i) => {
          const newDay = m.day !== day;
          day = m.day;
          const next = messages[i + 1];
          const lastOfRun = !next || next.authorId !== m.authorId || next.day !== m.day;
          const firstOfRun = newDay || messages[i - 1]?.authorId !== m.authorId;
          return (
            <div key={m.id} className={`msg ${m.mine ? "mine" : ""} ${lastOfRun ? "end" : ""}`}>
              {newDay && <p className="day"><span>{m.day}</span></p>}
              <div className="msg-row">
                {!m.mine && <span className="msg-face">{lastOfRun && <Avatar name={m.author} photo={m.photo} size={28} />}</span>}
                <article id={i === messages.length - 1 ? "latest" : undefined} className={`bubble ${m.mine ? "mine" : ""}`}>
                  {!m.mine && group && firstOfRun && <p className="bubble-who">{m.author}</p>}
                  {m.file ? <Attachment file={m.file} /> : <p className="bubble-text">{m.body}</p>}
                  <p className="bubble-time">
                    {m.canEdit && <button type="button" onClick={() => { setEditing({ id: m.id, body: m.body, before: editing ? editing.before : text }); setText(m.body); setProblem(null); field.current?.focus(); }}>Edit</button>}
                    {m.edited && "Edited · "}{m.time}
                  </p>
                </article>
              </div>
            </div>
          );
        })}
        {pending.map((w) => {
          const at = new Date(w.at);
          const done = sent.some((s) => s.clientId === w.clientId);
          const newDay = dayLabel(at) !== day;
          day = dayLabel(at);
          return (
            <div key={w.clientId} className="msg mine end">
              {newDay && <p className="day"><span>{day}</span></p>}
              <div className="msg-row">
                <article className={`bubble mine ${done ? "" : "waiting"}`}>
                  <p className="bubble-text">{w.body}</p>
                  <p className="bubble-time">{w.error ? "Not sent" : done ? clock(at) : stuck ? "Waiting for connection" : "Sending…"}</p>
                </article>
              </div>
              {w.error && (
                <p className="msg-problem small" role="alert">
                  {w.error} <button type="button" onClick={() => { retry(w.clientId); void flush(userId); }}>Try again</button> <button type="button" onClick={() => discard(w.clientId)}>Delete</button>
                </p>
              )}
            </div>
          );
        })}
      </div>
      {blocked ? <p className="notice info" role="status">You cannot write in this conversation any more because one of you blocked the other.</p> : (
        <>
        {editing && (
          <div className="room-replying">
            <Icon name="pen" size={16} />
            <span><strong>Edit your message</strong><span>{editing.body}</span></span>
            <button type="button" onClick={stopEditing} aria-label="Cancel the edit"><Icon name="close" size={16} /></button>
          </div>
        )}
        {problem && <p className="notice error" role="alert">{problem}</p>}
        <form className="composer" action={replyAction} onSubmit={send}>
          <input type="hidden" name="conversationId" value={conversationId ?? ""} />
          <input type="hidden" name="toUserId" value={toUserId ?? ""} />
          {!editing && <MediaButtons
            where={conversationId ? { target: "conversation", to: conversationId } : { target: "person", to: toUserId }}
            // The first message to someone makes the conversation: move to it.
            onSent={(r) => (conversationId ? router.refresh() : router.replace(`/messages/${r.conversationId}#latest`))}
          />}
          <label className="skip" htmlFor="reply">Your message</label>
          <textarea id="reply" ref={field} name="body" required maxLength={max} rows={1} placeholder="Message…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={keys} />
          <button className="send" type="submit" title={editing ? "Save" : "Send"} disabled={saving}><Icon name={editing ? "check" : "send"} size={20} /><span className="skip">{editing ? "Save" : "Send"}</span></button>
        </form>
        </>
      )}
    </>
  );
}
