// Messages written with no connection wait here, on the person's own phone, and are sent when
// the connection is back. Each carries its own id, so sending one twice never posts it twice.
export type Waiting = { clientId: string; userId: string; conversationId?: string; toUserId?: string; body: string; at: string; error?: string };
export type SendResult = { ok: true; conversationId: string } | { ok: false; error: string };

const KEY = "time-outbox";
export const OUTBOX_EVENT = "time-outbox";
export const SENT_EVENT = "time-sent";
// Says whether the last try to send got no answer (true) or reached the server (false).
export const TRIED_EVENT = "time-tried";
const report = (stuck: boolean) => window.dispatchEvent(new CustomEvent(TRIED_EVENT, { detail: stuck }));

export function waiting(userId: string): Waiting[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? "[]") as Waiting[]).filter((w) => w.userId === userId); } catch { return []; }
}
function save(all: Waiting[]) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage is full or switched off */ }
  window.dispatchEvent(new Event(OUTBOX_EVENT));
}
const all = (): Waiting[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
export const queue = (item: Waiting) => save([...all(), item]);
export const discard = (clientId: string) => save(all().filter((w) => w.clientId !== clientId));
export const retry = (clientId: string) => save(all().map((w) => (w.clientId === clientId ? { ...w, error: undefined } : w)));
// Keeps only this person's messages (someone else has signed in on the phone).
export const keepOnly = (userId: string) => save(all().filter((w) => w.userId === userId));

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

let sending: Promise<void> | null = null;

// Sends what is waiting, oldest first. It stops at the first message that cannot get through,
// so messages always arrive in the order they were written.
export function flush(userId: string): Promise<void> {
  sending ??= (async () => {
    const tried = new Set<string>();
    for (;;) {
      const next = waiting(userId).find((w) => !w.error && !tried.has(w.clientId));
      if (!next) return;
      tried.add(next.clientId);
      let res: Response;
      let result: SendResult;
      try {
        res = await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
        result = await res.json();
      } catch {
        report(true);
        return; // no connection, or the server is not answering: try again later
      }
      report(res.status >= 500);
      if (result.ok) {
        discard(next.clientId);
        window.dispatchEvent(new CustomEvent(SENT_EVENT, { detail: { ...next, conversationId: result.conversationId } }));
      } else if (res.status >= 500 || res.status === 401) {
        return;
      } else {
        save(all().map((w) => (w.clientId === next.clientId ? { ...w, error: result.ok ? undefined : result.error } : w)));
      }
    }
  })().finally(() => { sending = null; });
  return sending;
}
