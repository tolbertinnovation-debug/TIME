import Link from "next/link";
import { waitForCourseAction } from "@/app/academic-actions";
import { Icon } from "@/components/icons";
import { can, type Role } from "@/lib/permissions";

type Props = {
  courseId: string;
  open: boolean;
  when?: string; // e.g. "Applications open on Monday, April 14, 2027."
  role: Role | null;
  waiting?: boolean; // the student has asked to be told when it opens
  compact?: boolean;
};

// How to apply for a course, for whoever is looking: a visitor, a student or a member of staff.
export function CourseApply({ courseId, open, when = "Applications open soon.", role, waiting = false, compact = false }: Props) {
  const size = compact ? " sm" : "";
  const apply = `/apply?course=${encodeURIComponent(courseId)}`;
  const here = `/catalogue/${encodeURIComponent(courseId)}`;
  if (!role) {
    const next = encodeURIComponent(open ? apply : here);
    return (
      <div className="course-apply">
        {!open && !compact && <p className="small"><strong>{when}</strong></p>}
        <Link className={`btn${size}`} href={`/sign-up?next=${next}`}><Icon name="pen" size={16} />{open ? "Create an account to apply" : compact ? "Create an account" : "Create an account to be told when it opens"}</Link>
        {!compact && <p className="small muted">Applying is free. Already have an account? <Link href={`/sign-in?next=${next}`}>Sign in</Link>{open ? " and you will go straight to the application." : "."}</p>}
      </div>
    );
  }
  if (!can(role, "classes.apply")) return null;
  if (open) {
    return (
      <div className="course-apply">
        <Link className={`btn${size}`} href={apply}><Icon name="pen" size={16} />Apply now</Link>
      </div>
    );
  }
  if (compact) return <div className="course-apply"><p className="small muted">{waiting ? "You will be told when it opens." : when}</p></div>;
  return (
    <div className="course-apply">
      <p className="small"><strong>{when}</strong></p>
      <form action={waitForCourseAction}>
        <input type="hidden" name="courseId" value={courseId} />
        {waiting ? (
          <>
            <p className="small muted">You will get a notification as soon as this course opens for applications.</p>
            <input type="hidden" name="stop" value="yes" />
            <button className="btn ghost sm" type="submit">Stop telling me</button>
          </>
        ) : (
          <button className="btn" type="submit"><Icon name="bell" size={16} />Tell me when it opens</button>
        )}
      </form>
    </div>
  );
}
