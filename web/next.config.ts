import type { NextConfig } from "next";

const RAILWAY_URL = "https://web-production-68695.up.railway.app";

// The isolated test environment only (web/tests/sandbox — the owner, 2026-12-25): /api and /uploads go to its local
// stand-in for the server on this machine. Accepted only as a loopback address; the variable is never set anywhere
// else, so every other run — production included — rewrites to Railway exactly as before.
const SANDBOX_API = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(process.env.BIZCONTROL_SANDBOX_API_URL || "")
  ? (process.env.BIZCONTROL_SANDBOX_API_URL as string)
  : "";
const API_TARGET = SANDBOX_API || RAILWAY_URL;

const nextConfig: NextConfig = {
  typescript: { ignoreBuildErrors: true },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API_TARGET}/api/:path*` },
      { source: "/uploads/:path*", destination: `${API_TARGET}/uploads/:path*` },
    ];
  },
  async headers() {
    return [
      // Apple reads it to let the app open the attendance clock's links (/clock/…) instead of the browser — as JSON
      // (public/.well-known/apple-app-site-association; the app's side: ios/App/App/App.entitlements)
      {
        source: "/.well-known/apple-app-site-association",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
      {
        source: "/(.*)",
        headers: [
          // not in the sandbox: it runs on plain http on this machine, where "upgrade" turns a redirected request
          // (/api/products/ → /api/products) into https and fails it. Everywhere else — as before.
          ...(SANDBOX_API ? [] : [{
            key: "Content-Security-Policy",
            value: "upgrade-insecure-requests",
          }]),
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default nextConfig;
