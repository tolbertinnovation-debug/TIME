import { describe, expect, it } from "vitest";
import { conversationName, directKey, isOffice, isStaff, ROLE_GROUPS, roleGroupsFor } from "../../src/lib/message-rules";
import { ROLES } from "../../src/lib/permissions";

describe("message rules", () => {
  it("gives two people one private conversation, whoever writes first", () => {
    expect(directKey("a1", "b2")).toBe(directKey("b2", "a1"));
    expect(directKey("a1", "b2")).not.toBe(directKey("a1", "c3"));
  });

  it("lets only staff write to groups, and only the office write to every student", () => {
    expect(roleGroupsFor("STUDENT")).toEqual([]);
    for (const role of ROLES) {
      const keys = roleGroupsFor(role);
      expect(keys.includes("role:STUDENT")).toBe(isOffice(role));
      if (isStaff(role)) expect(keys).toContain("role:STAFF");
    }
    expect(ROLE_GROUPS["role:STAFF"].roles).not.toContain("STUDENT");
  });

  it("names a conversation by its title or the other people in it", () => {
    expect(conversationName("QuickBooks lecturers", ["Leo"], 2)).toBe("QuickBooks lecturers");
    expect(conversationName(null, ["Leo Lecturer"], 2)).toBe("Leo Lecturer");
    expect(conversationName(null, ["A", "B", "C"], 6)).toBe("A, B, C and 2 more");
    expect(conversationName(null, [], 1)).toBe("Only you");
  });
});
