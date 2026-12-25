// BizControl's own address, for the links BizFind gives to it (business login, the handoff, the footer). One constant,
// set by NEXT_PUBLIC_BIZCONTROL_URL — a test or staging build points it at its own BizControl (phase 0, S03,
// 2026-12-25). These are links a person follows, not calls BizFind makes, so the live address stays the default;
// the server's address (lib/api.ts) has no such default.
export const BIZCONTROL_URL = (process.env.NEXT_PUBLIC_BIZCONTROL_URL || "https://www.biz-control.com").replace(/\/$/, "");
