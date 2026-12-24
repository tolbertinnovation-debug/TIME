// True when a request was sent by the platform's own pages.
export function fromHere(request: Request): boolean {
  const origin = request.headers.get("origin");
  try { return Boolean(origin) && new URL(origin!).host === request.headers.get("host"); } catch { return false; }
}
