// Talks to the TIME Android app (version 1.1.0 or newer) when the platform is open inside it.
type Bridge = { postMessage: (text: string) => void; onmessage: ((e: { data: string }) => void) | null };
export const timeApp = () => (globalThis as { TIMEApp?: Bridge }).TIMEApp;

export function tellApp(message: object) {
  try { timeApp()?.postMessage(JSON.stringify(message)); } catch { /* not in the app */ }
}
