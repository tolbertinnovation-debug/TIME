import { clearFaultAction } from "@/app/system-actions";
import { Intro } from "@/components/intro";
import { Notices } from "@/components/notice";
import { callsHealth } from "@/lib/livekit";
import { pushHealth } from "@/lib/push";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "System health" };

const size = (bytes: number) => (bytes < 1_048_576 ? `${Math.round(bytes / 1024)} KB` : bytes < 1_073_741_824 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${(bytes / 1_073_741_824).toFixed(2)} GB`);

export default async function SystemHealth({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCapability("system.view");
  const params = await searchParams;
  const started = performance.now();
  await prisma.$queryRaw`SELECT 1`;
  const answer = Math.max(1, Math.round(performance.now() - started));
  const [[database], [files], faults, calls, push] = await Promise.all([
    prisma.$queryRaw<{ bytes: number }[]>`SELECT pg_database_size(current_database())::float8 AS bytes`,
    prisma.$queryRaw<{ photos: number; voices: number; bytes: number; month: number }[]>`
      SELECT count(*) FILTER (WHERE kind = 'photo')::int AS photos, count(*) FILTER (WHERE kind = 'voice')::int AS voices,
        COALESCE(sum(octet_length(data)), 0)::float8 AS bytes,
        COALESCE(sum(octet_length(data)) FILTER (WHERE "createdAt" > now() - interval '30 days'), 0)::float8 AS month
      FROM chat_file`,
    prisma.appError.findMany({ orderBy: { lastAt: "desc" }, take: 50 }),
    callsHealth(),
    pushHealth(),
  ]);
  return (
    <div className="stack lg">
      <div className="stack">
        <h1>System health</h1>
        <Intro more="When a page fails, on the server or on someone's phone, it is written down here without saying who was using it. Administrators are notified about each new kind of problem, at most once an hour.">How TIME Learning is doing, and anything that has gone wrong.</Intro>
      </div>
      <Notices params={params} />
      <div className="grid">
        <div className="tile"><b>{faults.length}</b><span>{faults.length === 1 ? "problem" : "problems"} to look at</span></div>
        <div className="tile"><b>{answer} ms</b><span>for the database to answer</span></div>
        <div className="tile"><b>{size(database.bytes)}</b><span>stored in the database</span></div>
        <div className="tile"><b>{size(files.bytes)}</b><span>of that is {files.photos} chat {files.photos === 1 ? "photo" : "photos"} and {files.voices} voice {files.voices === 1 ? "note" : "notes"} · {size(files.month)} in the last 30 days</span></div>
      </div>
      <p className={calls === "failing" ? "notice error" : "muted small"}>{calls === "ok" ? "Calls: working inside TIME Learning (LiveKit)." : calls === "off" ? "Calls: opening in Jitsi Meet. To have them inside TIME Learning, add the three LiveKit keys to the host's settings." : "Calls: LiveKit did not accept the keys, or did not answer. Check LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET in the host's settings."}</p>
      <p className={push === "failing" ? "notice error" : "muted small"}>{push === "ok" ? "Ringing with the app closed: working (Firebase)." : push === "off" ? "Ringing with the app closed: not set up. Add the two Firebase settings to the host's settings." : "Ringing with the app closed: Firebase did not accept the settings. Check FIREBASE_APP_CONFIG and FIREBASE_SERVICE_ACCOUNT in the host's settings."}</p>
      <p className="muted small">Compare the database size with the storage limit of your Neon plan.</p>
      <section className="stack" aria-labelledby="faults-h">
        <h2 id="faults-h">Problems</h2>
        {faults.length === 0 ? <p className="card">Nothing has gone wrong.</p> : (
          <div tabIndex={0} className="table-wrap"><table>
            <thead><tr><th>Last time</th><th>Where</th><th>What happened</th><th>Times</th><th><span className="skip">Action</span></th></tr></thead>
            <tbody>{faults.map((f) => (
              <tr key={f.id}>
                <td className="nowrap">{formatDateTime(f.lastAt)}</td>
                <td>{f.place}<div className="small muted">{f.source === "phone" ? "On a phone or computer" : "On the server"}</div></td>
                <td>{f.message}</td>
                <td>{f.count}</td>
                <td><form action={clearFaultAction}><input type="hidden" name="id" value={f.id} /><button className="btn ghost sm" type="submit" aria-label={`Mark as fixed: ${f.place}`}>Mark as fixed</button></form></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  );
}
