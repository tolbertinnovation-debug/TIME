import { setEnrolmentAction } from "@/app/people-control-actions";

// Pause, remove or bring back one student of a class (system administrators). A completed course stays as it is.
export function EnrolmentButtons({ id, status, name, from }: { id: string; status: string; name: string; from: "class" | "person" }) {
  if (status === "COMPLETED") return null;
  const button = (how: string, text: string, cls = "ghost") => <button className={`btn ${cls} sm`} type="submit" name="how" value={how} aria-label={`${text} ${name}`}>{text}</button>;
  return (
    <form className="row" action={setEnrolmentAction}>
      <input type="hidden" name="enrolmentId" value={id} /><input type="hidden" name="from" value={from} />
      {status === "ACTIVE" ? button("pause", "Pause") : button("back", "Bring back")}
      {status !== "WITHDRAWN" && button("remove", "Remove", "danger")}
    </form>
  );
}
