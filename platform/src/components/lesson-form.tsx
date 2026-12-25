import { saveLessonAction } from "@/app/teaching-actions";
import { LessonFileField } from "@/components/lesson-uploads";
import type { LessonFileRef } from "@/lib/lesson-media";

type Values = { id?: string; moduleId?: string; title?: string; kind?: "ONLINE" | "PRACTICAL"; body?: string; minutes?: number | null; resourceUrl?: string | null; videoUrl?: string | null; files?: LessonFileRef[]; status?: string };

export function LessonForm({ classId, modules, lesson = {} }: { classId: string; modules: { id: string; title: string }[]; lesson?: Values }) {
  return (
    <form className="card form" action={saveLessonAction}>
      <input type="hidden" name="classId" value={classId} />
      {lesson.id && <input type="hidden" name="lessonId" value={lesson.id} />}
      <div className="grid">
        <div className="field">
          <label htmlFor="moduleId">Module</label>
          <select id="moduleId" name="moduleId" required defaultValue={lesson.moduleId ?? modules[0]?.id}>
            {modules.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="kind">Kind of lesson</label>
          <select id="kind" name="kind" required defaultValue={lesson.kind ?? "ONLINE"}>
            <option value="ONLINE">Online: the student studies it and marks it complete</option>
            <option value="PRACTICAL">Practical: you or a facilitator sign it off</option>
          </select>
        </div>
      </div>
      <div className="field"><label htmlFor="title">Title</label><input id="title" name="title" type="text" required maxLength={140} defaultValue={lesson.title ?? ""} /></div>
      <div className="field">
        <label htmlFor="body">Lesson</label>
        <textarea id="body" name="body" required minLength={20} maxLength={20000} rows={14} defaultValue={lesson.body ?? ""} aria-describedby="body-hint" />
        <span className="hint" id="body-hint">Leave a blank line between paragraphs. Start a line with <code>#</code> for a heading, <code>-</code> for a bullet point or <code>1.</code> for a numbered step, and put <code>**</code> around words to make them <strong>bold</strong>. Keep it short enough to read on a phone.</span>
      </div>
      <div className="field">
        <label htmlFor="videoUrl">YouTube video <span className="muted">(optional)</span></label>
        <input id="videoUrl" name="videoUrl" type="text" inputMode="url" maxLength={300} placeholder="https://www.youtube.com/watch?v=…" defaultValue={lesson.videoUrl ?? ""} aria-describedby="video-hint" />
        <span className="hint" id="video-hint">Paste the link of a YouTube video. It plays inside the lesson, and only when the student presses play. To use your own recording, upload it to YouTube as &ldquo;Unlisted&rdquo; and paste its link.</span>
      </div>
      <div className="grid">
        <div className="field"><label htmlFor="minutes">Minutes to study <span className="muted">(optional)</span></label><input id="minutes" name="minutes" type="text" inputMode="numeric" maxLength={3} defaultValue={lesson.minutes ?? ""} /></div>
        <div className="field"><label htmlFor="resourceUrl">Link to notes, slides or audio <span className="muted">(optional)</span></label><input id="resourceUrl" name="resourceUrl" type="text" inputMode="url" maxLength={500} placeholder="https://" defaultValue={lesson.resourceUrl ?? ""} /></div>
      </div>
      <LessonFileField files={lesson.files ?? []} />
      {lesson.status === "PUBLISHED" ? (
        <div className="stack" style={{ gap: 6 }}><p className="small muted">Students can already open this lesson. They see your changes as soon as you save.</p><div><button className="btn" type="submit">Save changes</button></div></div>
      ) : (
        // The draft button comes first, so pressing Enter in a field never publishes by accident.
        <div className="row"><button className="btn ghost" type="submit" name="publish" value="no">Save draft</button><button className="btn" type="submit" name="publish" value="yes">Publish to students</button></div>
      )}
    </form>
  );
}
