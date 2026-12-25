import { describe, expect, it } from "vitest";
import { plainWords, readOrder, severalOrders, usableWords, whenIn } from "../../src/lib/assistant-orders";
import type { Role } from "../../src/lib/permissions";

const NOW = new Date("2026-12-24T22:00:00Z"); // a Thursday
const read = (q: string, role: Role = "ADMIN") => { const t = readOrder(q, role, NOW); return t ? [t.kind, t.args] : null; };

describe("orders the platform understands by itself", () => {
  it("knows the examples given to staff", () => {
    expect(read("Send a message to all lecturers about Monday's meeting")).toEqual(["send_message", { to: "All lecturers" }]);
    expect(read("Tell my class to bring their notebooks on Saturday", "LECTURER")).toEqual(["announce_class", { title: "Bring your notebooks on Saturday" }]);
    expect(read("Write a lesson about keeping records and save it as a draft", "LECTURER")).toEqual(["write_lesson", { title: "Keeping records", draft: "yes" }]);
    expect(read("Add a practical session for my class on Saturday at 10", "FACILITATOR")).toEqual(["add_session", { title: "Practical session", kind: "practical", when: "2026-12-26T10:00" }]);
    expect(read("Add a weekday class for QuickBooks in March 2027", "REGISTRAR")).toEqual(["create_class", { course: "QuickBooks", intake: "March 2027", schedule: "weekday" }]);
    expect(read("Assign Mary Doe to QuickBooks March 2027 weekday", "REGISTRAR")).toEqual(["assign_staff", { person: "Mary Doe", class: "QuickBooks March 2027 weekday" }]);
    expect(read("Create a new course name Trial Testing and make Samuel Tolbert the Lecturer and open the course to every administrator")).toEqual(["create_practice_course", { title: "Trial Testing", lecturer: "Samuel Tolbert" }]);
  });
  it("knows the other tasks, however politely they are asked", () => {
    expect(read("Hello, can you please post an announcement to my QuickBooks class about the test", "LECTURER")).toEqual(["announce_class", { class: "QuickBooks", title: "The test" }]);
    expect(read("remind the students in Early Childhood to pay their fees", "FACILITATOR")).toEqual(["send_message", { to: "Students in Early Childhood" }]);
    expect(read("tell mary doe that the office is closed", "FINANCE")).toEqual(["send_message", { to: "mary doe" }]);
    expect(read("Tell all staff saying: The office opens at 9.")?.[0]).toBe("send_message");
    expect(read("Announce to everyone that registration opens on January 4")).toEqual(["announce_community", {}]);
    expect(read("Tell everyone in the QuickBooks course that class starts at 2")).toEqual(["announce_class", { class: "QuickBooks", title: "Class starts at 2" }]);
    expect(read("make samuel tolbert a lecturer")).toEqual(["give_teaching_role", { person: "samuel tolbert", role: "lecturer" }]);
    expect(read("Open QuickBooks March 2027 weekday for applications", "REGISTRAR")).toEqual(["set_applications", { class: "QuickBooks March 2027 weekday", status: "open" }]);
    expect(read("Create an assignment about invoices for my class due January 9 at 5pm, 20 marks", "LECTURER")).toEqual(["create_assessment", { title: "Assignment: invoices", part: "assignment", type: "written", marks: "20", due: "2027-01-09T17:00" }]);
    expect(read("Create a new intake for June 2027")).toEqual(["create_intake", { name: "June 2027" }]);
    expect(read("Add a study centre called Kakata Centre in Margibi County")).toEqual(["create_centre", { name: "Kakata Centre", county: "Margibi" }]);
  });
  it("leaves questions, writing with no reader, and other people's tasks alone", () => {
    for (const q of ["How do I add a class and assign a lecturer?", "What is waiting for me?", "Make 5 quiz questions with answers about my course", "Write a welcome message for new students", "Write a polite fee reminder for students", "Tell me about the class", "Thank you", "Write a lesson plan about soil", "Add this to my lesson about records"]) {
      const t = read(q);
      if (q.includes("fee reminder")) expect(t?.[0]).toBe("send_message"); else expect(t, q).toBeNull();
    }
    expect(read("make samuel tolbert a lecturer", "REGISTRAR")).toBeNull();
    expect(read("Write a lesson about soil", "FINANCE")).toBeNull();
    expect(severalOrders("Add a class for QuickBooks and assign Mary Doe")).toBe(true);
    expect(severalOrders("Write a lesson about soil and save it as a draft")).toBe(false);
  });
  it("reads dates and times as people in Liberia say them", () => {
    expect(whenIn("tomorrow at 2", NOW)).toEqual({ date: "2026-12-25", time: "14:00" });
    expect(whenIn("on Thursday 10:30am", NOW)).toEqual({ date: "2026-12-31", time: "10:30" });
    expect(whenIn("9 January", NOW)).toEqual({ date: "2027-01-09", time: "" });
    expect(whenIn("February 31 at 9", NOW).date).toBe("");
    expect(whenIn("soon", NOW)).toEqual({ date: "", time: "" });
  });
  it("uses only real words, and has simple ones of its own", () => {
    expect(usableWords("I cannot make the change for you from here. Go to Messages.")).toBeNull();
    expect(usableWords("Dear class,\nPlease bring your notebook.\n[Your Name]")).toBe("Dear class,\nPlease bring your notebook.");
    expect(plainWords("announce_class", "Tell my class to bring their notebooks on Saturday")).toBe("Dear class,\n\nPlease bring your notebooks on Saturday.\n\nThank you.");
    expect(plainWords("send_message", "Send a message to all lecturers about Monday's meeting")).toBe("Dear all,\n\nThis message is about Monday's meeting.\n\nThank you.");
  });
});
