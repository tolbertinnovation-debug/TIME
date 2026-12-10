// Who may write to whom in Messages. Kept apart from the database code so it can be tested on its own.
import type { Role } from "@/lib/permissions";

// The TIME office: they may write to anyone on the platform.
export const OFFICE_ROLES = ["REGISTRAR", "FINANCE", "LEADERSHIP", "ADMIN"] as const satisfies readonly Role[];
// The office staff a student may write to directly. Leadership and administrators are reached through them.
export const STUDENT_OFFICE_ROLES = ["REGISTRAR", "FINANCE"] as const satisfies readonly Role[];
export const TEACHING_ROLES = ["LECTURER", "FACILITATOR"] as const satisfies readonly Role[];

export const isOffice = (role: Role) => (OFFICE_ROLES as readonly Role[]).includes(role);
export const isTeaching = (role: Role): role is (typeof TEACHING_ROLES)[number] => (TEACHING_ROLES as readonly Role[]).includes(role);
export const isStaff = (role: Role) => role !== "STUDENT";

export const MESSAGE_MAX = 3000;
// A group conversation is for working together; a larger audience gets separate messages.
export const GROUP_MAX = 60;
export const SEPARATE_MAX = 500;
// So a student account cannot be used to flood staff inboxes.
export const STUDENT_PER_HOUR = 30;

// Two people always share one private conversation.
export const directKey = (a: string, b: string) => [a, b].sort().join(":");

// Groups of people a staff member can write to in one go.
export const ROLE_GROUPS = {
  "role:LECTURER": { label: "All lecturers", roles: ["LECTURER"] },
  "role:FACILITATOR": { label: "All study centre facilitators", roles: ["FACILITATOR"] },
  "role:OFFICE": { label: "All office staff (registrar, finance, leadership, administrators)", roles: [...OFFICE_ROLES] },
  "role:STAFF": { label: "All staff", roles: ["LECTURER", "FACILITATOR", ...OFFICE_ROLES] },
  "role:STUDENT": { label: "All students", roles: ["STUDENT"] },
} as const satisfies Record<string, { label: string; roles: readonly Role[] }>;
export type RoleGroupKey = keyof typeof ROLE_GROUPS;

export function roleGroupsFor(role: Role): RoleGroupKey[] {
  if (!isStaff(role)) return [];
  const keys: RoleGroupKey[] = ["role:STAFF", "role:LECTURER", "role:FACILITATOR", "role:OFFICE"];
  // Writing to every student is an office task, e.g. a fee reminder or a new term notice.
  if (isOffice(role)) keys.push("role:STUDENT");
  return keys;
}

// How a conversation is named in the inbox: its title, or the other people in it.
export function conversationName(title: string | null, others: string[], total: number): string {
  if (title) return title;
  if (!others.length) return "Only you";
  const shown = others.slice(0, 3).join(", ");
  const rest = total - 1 - Math.min(others.length, 3);
  return rest > 0 ? `${shown} and ${rest} more` : shown;
}
