import { describe, expect, it } from "vitest";
import { pick, readTasks, taskInstructions, tasksFor } from "../../src/lib/assistant-tasks";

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
  it("chooses an option only when it is clear which one is meant", () => {
    const classes = ["Weekday afternoons", "Saturdays"].map((t) => ({ value: t, label: `QuickBooks · March 2027 · ${t}` }));
    expect(pick(classes, "QuickBooks March 2027 saturday").value).toBe("Saturdays");
    expect(pick(classes, "QuickBooks").value).toBe("");
    const people = [{ value: "1", label: "SAMUEL S TOLBERT · Lecturer" }, { value: "2", label: "Samuel Doe · Lecturer" }];
    expect(pick(people, "Samuel Tolbert", 1).value).toBe("1");
    expect(pick(people, "Mary Tolbert", 1).value).toBe("");
  });
});
