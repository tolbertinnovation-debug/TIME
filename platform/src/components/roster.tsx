import Link from "next/link";
import { removeStudentAction } from "@/app/academic-actions";
import { EnrolmentButtons } from "@/components/enrolment-buttons";
import { ENROLMENT_LABEL } from "@/lib/academics";
import { formatDate } from "@/lib/format";

const PILL = { ACTIVE: "ok", WITHDRAWN: "bad", DEFERRED: "wait", COMPLETED: "" } as const;

type Row = { id: string; userId: string; status: keyof typeof PILL; enrolledAt: Date; user: { name: string; studentNumber: string | null; phone: string | null; county: string | null } };

// The list of students in a class, shown to staff. manage: may take out a student added by mistake.
// control: a system administrator, who may pause, remove or bring back anyone.
export function Roster({ enrolments, manage = false, control = false }: { enrolments: Row[]; manage?: boolean; control?: boolean }) {
  return (
    <div tabIndex={0} className="table-wrap"><table>
      <thead><tr><th>Student</th><th>Student number</th><th>County</th><th>Phone</th><th>Enrolled</th><th>Status</th>{(manage || control) && <th><span className="skip">Actions</span></th>}</tr></thead>
      <tbody>
        {enrolments.map((e) => (
          <tr key={e.id}>
            <td>{control ? <Link href={`/admin/users/${e.userId}`}>{e.user.name}</Link> : e.user.name}</td>
            <td className="nowrap">{e.user.studentNumber ?? "—"}</td>
            <td>{e.user.county ?? "—"}</td>
            <td className="nowrap">{e.user.phone ?? "—"}</td>
            <td className="nowrap">{formatDate(e.enrolledAt)}</td>
            <td><span className={`pill ${PILL[e.status]}`}>{ENROLMENT_LABEL[e.status]}</span></td>
            {control ? <td><EnrolmentButtons id={e.id} status={e.status} name={e.user.name} from="class" /></td> : manage && <td>{e.status === "ACTIVE" && <form action={removeStudentAction}><input type="hidden" name="enrolmentId" value={e.id} /><button className="btn ghost sm" type="submit" aria-label={`Remove ${e.user.name}`}>Remove</button></form>}</td>}
          </tr>
        ))}
        {enrolments.length === 0 && <tr><td colSpan={manage || control ? 7 : 6}>No students are enrolled yet.</td></tr>}
      </tbody>
    </table></div>
  );
}
