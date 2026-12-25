// Small line icons drawn for TIME Learning (24 × 24, stroked in the current text colour).
// They are decoration only: every icon sits beside a text label, so screen readers skip them.
const PATHS = {
  user: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21a8 8 0 0 1 16 0"],
  link: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
  lock: ["M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z", "M8 11V8a4 4 0 0 1 8 0v3", "M12 15v2"],
  eye: ["M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
  eyeoff: ["M4 4l16 16", "M9.9 5.2A10.6 10.6 0 0 1 12 5c6.500 0 10 7 10 7a17 17 0 0 1-3 3.8M6.5 6.6C3.700 8.500 2 12 2 12s3.500 7 10 7a10 10 0 0 0 4.300-.9", "M9.9 9.9a3 3 0 0 0 4.2 4.2"],
  home: ["M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"],
  book: ["M4 19.5V5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h14", "M8 7h8M8 11h6"],
  wallet: ["M3 7a2 2 0 0 1 2-2h13v4", "M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z", "M16.5 14.5h.01"],
  award: ["M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z", "m8.5 14 -1.5 7 5-3 5 3-1.5-7"],
  pen: ["M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z", "M14 7l3 3"],
  chart: ["M3 21h18", "M6 17v-5M11 17V7M16 17v-8M21 17V4"],
  board: ["M3 4h18v12H3z", "M12 16v4M8 21h8", "M7 9l3 3 3-3 4 3"],
  grid: ["M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"],
  shield: ["M12 3l8 3v6c0 5-3.4 8.3-8 9-4.6-.7-8-4-8-9V6z", "m9 12 2 2 4-4"],
  help: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M9.6 9.2a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.4", "M12 17h.01"],
  bell: ["M6 17v-6a6 6 0 1 1 12 0v6l1.5 2h-15z", "M10 21a2 2 0 0 0 4 0"],
  calendar: ["M4 6h16v15H4z", "M4 10h16M8 3v5M16 3v5"],
  clock: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 7v5l3 2"],
  play: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "m10 8.5 5 3.5-5 3.5z"],
  check: ["M20 6 9 17l-5-5"],
  layers: ["m12 3 9 5-9 5-9-5z", "m3 13 9 5 9-5"],
  users: ["M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M2 21a7 7 0 0 1 14 0", "M16 3.5a4 4 0 0 1 0 7.5M18 14a6 6 0 0 1 4 7"],
  inbox: ["M3 13h5l2 3h4l2-3h5", "M5 5h14l2 8v6H3v-6z"],
  chat: ["M21 12a8.5 8.5 0 0 1-12.4 7.5L3.5 21l1.5-4.6A8.5 8.5 0 1 1 21 12z", "M8.5 12h.01M12 12h.01M15.5 12h.01"],
  spark: ["M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z", "M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"],
  send: ["M21 3 10.5 13.5", "M21 3l-6.5 18-4-7.5L3 9.5z"],
  mic: ["M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3z", "M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"],
  micoff: ["M4 4l16 16", "M9 9v3a3 3 0 0 0 5 2.200M15 10.500V6a3 3 0 0 0-5.700-1.300", "M5.500 11.500a6.500 6.500 0 0 0 10.500 5M18.500 11.500a6.500 6.500 0 0 1-.6 2.700M12 18v3"],
  videooff: ["M4 4l16 16", "M10 6h4a2 2 0 0 1 2 2v4M16 16.500a2 2 0 0 1-2 1.500H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2", "m16 10.500 6-3.500v10l-3-1.700"],
  turn: ["M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5", "M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5"],
  phone: ["M5 3h4l2 5-2.500 1.500a12 12 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"],
  video: ["M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z", "m16 10.500 6-3.500v10l-6-3.500"],
  back: ["M15 5l-7 7 7 7"],
  copy: ["M9 9h11v11H9z", "M5 15H4V4h11v1"],
  close: ["M6 6l12 12M18 6 6 18"],
  pin: ["M9 4h6l-1 5 3 3v2H7v-2l3-3z", "M12 14v7"],
  download: ["M12 4v11M7 11l5 5 5-5", "M5 20h14"],
  plus: ["M12 5v14M5 12h14"],
  megaphone: ["M3 10v4h3l6 4V6L6 10z", "M16 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"],
  camera: ["M4 8h3l2-3h6l2 3h3v11H4z", "M12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"],
  flag: ["M5 21V4", "M5 4h11l-2 4 2 4H5"],
  block: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M5.6 5.6l12.8 12.8"],
  search: ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "m20 20-4-4"],
  globe: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M3 12h18", "M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"],
  signout: ["M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4", "M10 17l5-5-5-5M15 12H3"],
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className ? `icon ${className}` : "icon"} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
