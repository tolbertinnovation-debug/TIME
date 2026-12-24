import { describe, expect, it } from "vitest";
import { guessTask, pick, readTasks, taskInstructions, tasksFor } from "../../src/lib/assistant-tasks";

describe("tasks the assistant can prepare", () => {
  it("reads tasks from what Grandpa AI wrote, whatever is around them", () => {
    const raw = 'I will prepare that.\nTASK {"task":"create_class","course":"QuickBooks","places":30}\n```json\nTASK: {"task":"announce_class","message":"Hello {all},\nsee \\"you\\" soon"}\n```';
    const { text, tasks } = readTasks(raw, "ADMIN");
    expect(text).toBe("I will prepare that.");
    expect(tasks).toEqual([
      { kind: "create_class", args: { course: "QuickBooks", places: "30" } },
      { kind: "announce_class", args: { message: 'Hello {all},\nsee "you" soon' } },
    ]);
  });
  it("drops what the role may not do, what is unknown and what is cut off", () => {
    expect(readTasks('TASK {"task":"give_teaching_role","person":"Me"}', "LECTURER").tasks).toEqual([]);
    expect(readTasks('TASK {"task":"confirm_payment","amount":5}', "ADMIN")).toEqual({ text: "", tasks: [] });
    expect(readTasks('Fine. TASK {"task":"write_lesson","text":"It stops he', "ADMIN")).toEqual({ text: "Fine.", tasks: [] });
    expect(tasksFor("STUDENT")).toEqual([]);
    expect(tasksFor("FINANCE")).toEqual(["send_message", "announce_community"]);
    expect(taskInstructions("ADMIN").length).toBeLessThan(5000);
    expect(taskInstructions("LECTURER")).not.toContain("give_teaching_role:");
  });
  it("understands plain orders by itself, but not questions", () => {
    expect(guessTask("Create a new course name Trial Testing and make Samuel Tolbert the Lecturer and open the course to every administrator", "ADMIN"))
      .toEqual({ kind: "create_practice_course", args: { title: "Trial Testing", lecturer: "Samuel Tolbert" } });
    expect(guessTask("Please add a weekday class for QuickBooks in March 2027", "REGISTRAR")).toEqual({ kind: "create_class", args: { course: "QuickBooks", intake: "March 2027", schedule: "weekday" } });
    expect(guessTask("Assign Leo Lecturer to QuickBooks March 2027 weekday", "ADMIN")).toEqual({ kind: "assign_staff", args: { person: "Leo Lecturer", class: "QuickBooks March 2027 weekday" } });
    expect(guessTask("make samuel tolbert a lecturer", "ADMIN")).toEqual({ kind: "give_teaching_role", args: { person: "samuel tolbert", role: "lecturer" } });
    expect(guessTask("make samuel tolbert a lecturer", "REGISTRAR")).toBeNull();
    for (const q of ["How do I add a class and assign a lecturer?", "Make 5 quiz questions with answers about my course", "Write a message to all lecturers"]) expect(guessTask(q, "ADMIN")).toBeNull();
  });
  it("chooses an option only when it is clear which one is meant", () => {
    const classes = ["Weekday afternoons", "Saturdays"].map((t) => ({ value: t, label: `QuickBooks · March 2027 · ${t}` }));
    expect(pick(classes, "QuickBooks March 2027 saturday").value).toBe("Saturdays");
    expect(pick(classes, "QuickBooks").value).toBe("");
    const people = [{ value: "1", label: "SAMUEL S TOLBERT · Lecturer" }, { value: "2", label: "Samuel Doe · Lecturer" }];
    expect(pick(people, "Samuel Tolbert", 1).value).toBe("1");
    expect(pick(people, "Mary Tolbert", 1).value).toBe("");
  });
});
