import { can, type Role } from "./permissions";

// Asking for an account to be deleted. The request reaches the registrar's help desk like any other
// account question, and an administrator erases the account from that request.
export const DELETION_SUBJECT = "Please delete my account";
export const DELETION_REASON_MAX = 1000;
export const ERASED_NAME = "Deleted account";

// What is removed and what TIME must keep. Shown in the app, on the public page and to the administrator.
export const DELETION_REMOVES = [
  "Your name, email address, phone number, photo, county and \"About me\"",
  "Your password and sign-in, so the account can no longer be used",
  "Your notifications and the courses you asked to hear about",
  "Photos and voice notes you sent in chats",
] as const;
export const DELETION_KEEPS = [
  "Results, attendance, certificates and transcripts, so that a certificate can still be checked and the Ministry of Education's records stay complete",
  "Fee and payment records, which TIME must keep for its accounts",
  "Messages you posted in classes, chats and help requests, shown under \"Deleted account\"",
  "The activity log of important actions, kept for security and to settle disputes",
] as const;

// Why an account cannot be erased, or null when it can.
export function eraseProblem(input: {
  actorId: string;
  actorRole: Role;
  targetId: string;
  targetRole: Role;
  activeAdminCount: number;
  alreadyErased: boolean;
}): string | null {
  if (!can(input.actorRole, "users.manage")) return "Only an administrator can delete accounts.";
  if (input.actorId === input.targetId) return "You cannot delete your own account here. Ask another administrator.";
  if (input.alreadyErased) return "This account has already been deleted.";
  if (input.targetRole === "ADMIN" && input.activeAdminCount <= 1) return "This is the only administrator and cannot be deleted.";
  return null;
}
