import type { NextConfig } from "next";

// What a page may load. Everything comes from the platform itself: no outside scripts, fonts, frames or
// trackers. Next.js needs inline scripts and styles to start the page, so those are allowed.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  // Calls: LiveKit carries the sound and picture. The tests use a LiveKit of their own.
  `connect-src 'self' wss://*.livekit.cloud https://*.livekit.cloud${process.env.CALL_TEST_SERVER ? ` ws://${process.env.CALL_TEST_SERVER} http://${process.env.CALL_TEST_SERVER}` : ""}`,
  // The only outside content a page may show: a lesson's YouTube video, in YouTube's privacy mode.
  "frame-src https://www.youtube-nocookie.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          // Browsers that have visited once always use HTTPS afterwards.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()" },
        ],
      },
      // The service worker must always be checked for a newer copy.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};

export default nextConfig;
