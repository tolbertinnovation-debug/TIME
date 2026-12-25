// Who may do what. Every page and every action checks these rules on the server;
// hiding a link in the menu is never the protection.

export const ROLES = ["STUDENT", "LECTURER", "FACILITATOR", "REGISTRAR", "FINANCE", "LEADERSHIP", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  STUDENT: "Student",
  LECTURER: "Lecturer",
  FACILITATOR: "Study centre facilitator",
  REGISTRAR: "Registrar",
  FINANCE: "Finance officer",
  LEADERSHIP: "Academic leadership",
  ADMIN: "System administrator",
};

export const CAPABILITIES = {
  // See the administration area at all
  "admin.area": ["ADMIN", "LEADERSHIP", "REGISTRAR", "FINANCE"],
  // Read the full activity log
  "activity.view": ["ADMIN", "LEADERSHIP"],
  // See faults, speed and storage
  "system.view": ["ADMIN"],
  // See the list of accounts
  "users.view": ["ADMIN", "LEADERSHIP", "REGISTRAR"],
  // Change roles, suspend and restore accounts
  "users.manage": ["ADMIN"],
  // Put anyone in any class, pause or remove them, and delete accounts
  "people.control": ["ADMIN"],
  // See every approval request and its outcome, whatever its type
  "approvals.viewAll": ["ADMIN", "LEADERSHIP"],
  // Create intakes, study centres and classes; assign class staff
  "setup.manage": ["ADMIN", "REGISTRAR"],
  // See classes and who is enrolled in them
  "enrolments.view": ["ADMIN", "REGISTRAR", "LEADERSHIP"],
  // Set a new password for another person
  "users.resetPassword": ["ADMIN"],
  // Apply to join a class
  "classes.apply": ["STUDENT"],
  // Open every classroom from one page: chats, lessons, sessions, assessments and marks
  "classrooms.view": ["ADMIN"],
  // Read every course's lessons, including drafts, and remove one that is wrong
  "content.review": ["LEADERSHIP", "ADMIN"],
  // See fees, payments and balances
  "finance.view": ["FINANCE", "ADMIN", "LEADERSHIP"],
  // Confirm or reject payments, add charges, record payments, change payment details
  "finance.manage": ["FINANCE", "ADMIN"],
  // See every certificate that has been issued
  "certificates.view": ["ADMIN", "REGISTRAR", "LEADERSHIP"],
  // Withdraw a certificate that should not stand
  "certificates.revoke": ["ADMIN", "LEADERSHIP"],
  // Set the last paper certificate number, so platform numbers continue from it
  "certificates.numbering": ["ADMIN", "REGISTRAR"],
  // Add sponsors, link them to students and produce progress summaries
  "sponsors.manage": ["ADMIN", "REGISTRAR"],
  // Open any student's transcript, and download enrolment and results reports
  "records.view": ["ADMIN", "REGISTRAR", "LEADERSHIP"],
  // Read a class's full gradebook to review results before they are published
  "results.review": ["LEADERSHIP", "ADMIN"],
  // Look into reported people, and remove messages, pin and pause the TIME Community chat
  "people.moderate": ["ADMIN", "REGISTRAR", "LEADERSHIP"],
  // Post an announcement in the TIME Community, which notifies everyone
  "community.announce": ["ADMIN", "REGISTRAR", "LEADERSHIP", "FINANCE"],
} as const satisfies Record<string, readonly Role[]>;

export type Capability = keyof typeof CAPABILITIES;

export function can(role: Role, capability: Capability): boolean {
  return (CAPABILITIES[capability] as readonly Role[]).includes(role);
}

// Approvals. Each type has its usual approver; a system administrator can always step in.
export const APPROVAL_TYPES = ["STAFF_ACCESS", "APPLICATION", "ENROLMENT_CHANGE", "COURSE_PUBLISH", "GRADES", "GRADE_APPEAL", "PAYMENT_ARRANGEMENT", "CERTIFICATE_VERIFY", "CERTIFICATE_ISSUE", "REFUND"] as const;
export type ApprovalType = (typeof APPROVAL_TYPES)[number];

export const APPROVAL_LABEL: Record<ApprovalType, string> = {
  STAFF_ACCESS: "Staff access",
  APPLICATION: "Application",
  ENROLMENT_CHANGE: "Withdrawal or deferral",
  COURSE_PUBLISH: "Lessons to publish",
  GRADES: "Results to publish",
  GRADE_APPEAL: "Result appeal",
  PAYMENT_ARRANGEMENT: "More time to pay",
  CERTIFICATE_VERIFY: "Certificate: check the record",
  CERTIFICATE_ISSUE: "Certificate: approve and issue",
  REFUND: "Refund",
};

const APPROVERS: Record<ApprovalType, readonly Role[]> = {
  STAFF_ACCESS: ["ADMIN"],
  APPLICATION: ["REGISTRAR"],
  ENROLMENT_CHANGE: ["REGISTRAR"],
  COURSE_PUBLISH: ["LEADERSHIP"],
  GRADES: ["LEADERSHIP"],
  GRADE_APPEAL: ["LEADERSHIP"],
  PAYMENT_ARRANGEMENT: ["FINANCE"],
  CERTIFICATE_VERIFY: ["REGISTRAR"],
  CERTIFICATE_ISSUE: ["LEADERSHIP"],
  // Money leaving TIME is asked for by Finance and approved by academic leadership.
  REFUND: ["LEADERSHIP"],
};

// What each kind of class staff may do. An administrator may do all of it, to step in when needed.
export type ClassAccess = "LECTURER" | "FACILITATOR" | "ADMIN";
export const CLASS_TASKS = {
  // Write lessons and publish them
  "content.edit": ["LECTURER", "ADMIN"],
  // Post announcements to the class
  "announcements.post": ["LECTURER", "ADMIN"],
  // Set assessments, mark work and send results for approval
  "assessments.manage": ["LECTURER", "ADMIN"],
  // Remove a post from the class discussion
  "discussion.moderate": ["LECTURER", "ADMIN"],
  // Schedule sessions, take attendance, sign off practical work
  "sessions.manage": ["LECTURER", "FACILITATOR", "ADMIN"],
} as const satisfies Record<string, readonly ClassAccess[]>;
export type ClassTask = keyof typeof CLASS_TASKS;

export const classCan = (access: ClassAccess, task: ClassTask) => (CLASS_TASKS[task] as readonly ClassAccess[]).includes(access);

export function canDecide(role: Role, type: ApprovalType): boolean {
  return role === "ADMIN" || APPROVERS[type].includes(role);
}

// Nobody decides their own request, except that an administrator may, so work never stops when they
// are the only one. Money, certificates and their own appealed marks always need a second person.
const NEEDS_SECOND_PERSON: readonly ApprovalType[] = ["REFUND", "PAYMENT_ARRANGEMENT", "CERTIFICATE_VERIFY", "CERTIFICATE_ISSUE", "GRADE_APPEAL"];
export const canDecideOwn = (role: Role, type: ApprovalType): boolean => role === "ADMIN" && !NEEDS_SECOND_PERSON.includes(type);

// The approval types a role sees in the inbox: all of them for administrators and leadership,
// otherwise only the types that role decides.
export function visibleApprovalTypes(role: Role): ApprovalType[] {
  if (can(role, "approvals.viewAll")) return [...APPROVAL_TYPES];
  return APPROVAL_TYPES.filter((t) => APPROVERS[t].includes(role));
}

// Applications are the only requests that may be approved several at a time: during an intake the
// Registrar may face dozens. Results, money and certificates are always decided one by one.
export const BULK_APPROVAL_TYPES = ["APPLICATION"] as const satisfies readonly ApprovalType[];
export const BULK_APPROVAL_LIMIT = 100;

export const seesApprovals = (role: Role) => visibleApprovalTypes(role).length > 0;

// Roles a person may ask for. Administrator access is only ever given directly by another administrator.
export const REQUESTABLE_ROLES = ["LECTURER", "FACILITATOR", "REGISTRAR", "FINANCE", "LEADERSHIP"] as const satisfies readonly Role[];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

// Rules for changing another account, so the platform can never be left without an administrator.
export function roleChangeProblem(input: {
  actorId: string;
  actorRole: Role;
  targetId: string;
  targetRole: Role;
  newRole: Role;
  activeAdminCount: number;
}): string | null {
  if (!can(input.actorRole, "users.manage")) return "You are not allowed to change roles.";
  if (input.actorId === input.targetId) return "You cannot change your own role. Ask another administrator.";
  if (input.targetRole === "ADMIN" && input.newRole !== "ADMIN" && input.activeAdminCount <= 1) {
    return "This is the only administrator. Make another person an administrator first.";
  }
  return null;
}

export function suspendProblem(input: {
  actorId: string;
  actorRole: Role;
  targetId: string;
  targetRole: Role;
  activeAdminCount: number;
}): string | null {
  if (!can(input.actorRole, "users.manage")) return "You are not allowed to suspend accounts.";
  if (input.actorId === input.targetId) return "You cannot suspend your own account.";
  if (input.targetRole === "ADMIN" && input.activeAdminCount <= 1) return "This is the only administrator and cannot be suspended.";
  return null;
}

// Help desk: who answers which kind of request. Fee questions go to finance; the rest to the registrar.
export const SUPPORT_CATEGORIES = ["ACCOUNT", "COURSE", "FEES", "TECHNICAL", "OTHER"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export const SUPPORT_LABEL: Record<SupportCategory, string> = {
  ACCOUNT: "My account or sign-in", COURSE: "My class or lessons", FEES: "Fees and payments", TECHNICAL: "Something is not working", OTHER: "Something else",
};

export function supportCategoriesFor(role: Role): SupportCategory[] {
  if (role === "ADMIN") return [...SUPPORT_CATEGORIES];
  if (role === "REGISTRAR") return SUPPORT_CATEGORIES.filter((c) => c !== "FEES");
  if (role === "FINANCE") return ["FEES"];
  return [];
}
