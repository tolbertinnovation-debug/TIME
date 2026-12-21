import { describe, expect, it } from "vitest";
import { eraseProblem } from "../../src/lib/account-deletion";
import { erasedEmail, realEmail } from "../../src/lib/phone";

const base = { actorId: "a", actorRole: "ADMIN" as const, targetId: "s", targetRole: "STUDENT" as const, activeAdminCount: 1, alreadyErased: false };

describe("eraseProblem", () => {
  it("lets an administrator delete someone else's account", () => expect(eraseProblem(base)).toBeNull());
  it("refuses anyone who is not an administrator", () => expect(eraseProblem({ ...base, actorRole: "REGISTRAR" })).toMatch(/Only an administrator/));
  it("refuses an administrator's own account", () => expect(eraseProblem({ ...base, targetId: "a" })).toMatch(/your own account/));
  it("refuses an account already deleted", () => expect(eraseProblem({ ...base, alreadyErased: true })).toMatch(/already been deleted/));
  it("keeps the last administrator", () => {
    expect(eraseProblem({ ...base, targetId: "b", targetRole: "ADMIN" })).toMatch(/only administrator/);
    expect(eraseProblem({ ...base, targetId: "b", targetRole: "ADMIN", activeAdminCount: 2 })).toBeNull();
  });
});

describe("erasedEmail", () => {
  it("is never shown as a real email and is the same each time", () => {
    expect(realEmail(erasedEmail("User_ABC-1"))).toBeNull();
    expect(erasedEmail("User_ABC-1")).toBe(erasedEmail("User_ABC-1"));
    expect(erasedEmail("User_ABC-1")).toMatch(/^deleted-userabc1@/);
  });
});
