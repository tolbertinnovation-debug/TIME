import Link from "next/link";
import { Icon } from "@/components/icons";
import { can, type Role } from "@/lib/permissions";

// How to apply for a course, for whoever is looking: a visitor, a student or a member of staff.
export function CourseApply({ courseId, open, role, compact = false }: { courseId: string; open: boolean; role: Role | null; compact?: boolean }) {
  const size = compact ? " sm" : "";
  if (!role) {
    return (
      <div className="course-apply">
        <Link className={`btn${size}`} href="/sign-up"><Icon name="pen" size={16} />Create an account to apply</Link>
        {!compact && <p className="small muted">Applying is free. Already have an account? <Link href="/sign-in">Sign in</Link>, then choose Apply.</p>}
      </div>
    );
  }
  if (!can(role, "classes.apply")) return null;
  return (
    <div className="course-apply">
      {open ? (
        <Link className={`btn${size}`} href={`/apply?course=${encodeURIComponent(courseId)}`}><Icon name="pen" size={16} />Apply now</Link>
      ) : (
        <p className="small muted">{compact ? "Applications open soon." : "Applications for this course are not open yet. When the registrar opens a class, you can apply here."}</p>
      )}
    </div>
  );
}
