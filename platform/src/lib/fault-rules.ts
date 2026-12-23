// What is written down when something fails: enough to find the fault, nothing about the person.

// Codes, record numbers and anything like them in an address become [id].
export function cleanPlace(path: string): string {
  return path.split(/[?#]/)[0].split("/").map((part) => (/^[a-z-]{1,24}$/i.test(part) || /^\[.+\]$/.test(part) || !part ? part : "[id]")).join("/").slice(0, 120) || "/";
}

export function cleanMessage(message: string): string {
  // Database faults run over many lines; the last one says what went wrong.
  const line = message.split("\n").map((l) => l.trim()).filter(Boolean).pop() ?? "Unknown fault";
  return line
    .replace(/https?:\/\/\S+/g, "[address]")
    .replace(/\S+@\S+/g, "[email]")
    .replace(/(["'`])(?:(?!\1).){25,}\1/g, "$1[text]$1")
    .replace(/\b[a-z0-9]{20,}\b/gi, "[id]")
    .replace(/\+?\d[\d\s-]{5,}\d/g, "[number]")
    .slice(0, 240);
}

// Lost connections, pages left early and browser noise are not faults of the platform.
const NOISE = /aborted|ECONNRESET|Failed to fetch|Load failed|NetworkError|network error|ResizeObserver|^Script error|ChunkLoadError|Loading chunk|dynamically imported module/i;
export const isNoise = (message: string) => !message.trim() || NOISE.test(message);
