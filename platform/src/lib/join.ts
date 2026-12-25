import { publicUrl } from "@/lib/deploy-check";

// The address of a class's registration link.
export const joinUrl = (code: string) => `${(publicUrl(process.env) ?? "https://learn.timeliberia.org").replace(/\/$/, "")}/join/${code}`;
