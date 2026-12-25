// Single source of truth for the public BizFind app URL.
//
// BizFind is the public platform — customers and business owners enter and
// register there; BizControl (this app) is the management interface only.
// Every register/login link that points at BizFind must read this constant,
// never a hardcoded domain, so the address lives in exactly one place:
// the NEXT_PUBLIC_BIZFIND_URL deployment env var.
//
// It is intentionally empty when the env var is unset — that is a deployment
// misconfiguration to fix by setting the var (after BizFind's own domain/
// deployment is live), not something to paper over with a hardcoded fallback.
export const BIZFIND_URL = (process.env.NEXT_PUBLIC_BIZFIND_URL || "").replace(/\/$/, "");

// The server's address for code that runs on the server too (page metadata, the theme in the page) — the same env
// vars lib/api.ts reads, and the same rule: no production address as a fallback, so a test or staging build can
// never reach the live server by a missing env var (2.0 FINDINGS #2; phase 0, S03 — 2026-12-25). Production sets
// NEXT_PUBLIC_API_URL; without it the app's own calls (lib/api.ts) would not work either.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE || "")
    .replace(/^http:\/\//, "https://").replace(/\/$/, "");
