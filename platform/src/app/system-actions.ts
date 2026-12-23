"use server";

import { audit } from "@/lib/audit";
import { back } from "@/lib/action-helpers";
import { prisma } from "@/lib/db";
import { requireCapability } from "@/lib/session";

// Takes a fault off the list. If it happens again it comes back, and the administrators are told.
export async function clearFaultAction(form: FormData) {
  const user = await requireCapability("system.view");
  const id = String(form.get("id") ?? "");
  const fault = await prisma.appError.findUnique({ where: { id } });
  if (fault) {
    await prisma.appError.deleteMany({ where: { id } });
    await audit({ actor: user, action: "setting.fault_cleared", summary: `${user.name} marked a problem on ${fault.place} as fixed`, entityType: "app_error", entityId: id, meta: { message: fault.message } });
  }
  back("/admin/system", "ok", "Marked as fixed. If it happens again, you will be told.");
}
