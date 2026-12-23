import type { Instrumentation } from "next";

// Every page or request that fails on the server passes through here.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recordFault } = await import("@/lib/faults");
  await recordFault("server", context.routePath || request.path, error instanceof Error ? error.message : String(error));
};
