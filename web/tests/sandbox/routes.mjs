// All 104 page routes of the two apps (81 BizControl + 23 BizFind, as in git — DOT's 02-ALL-PAGES.md) — the route
// list the screenshots go by, and the tracker (ROUTES.md) is made from. Each: the app, the route as in the code, the
// address it is opened at (a dynamic part filled with the synthetic data's ids), who opens it, and its kind:
//   page — a screen; dynamic — a screen of one record; token — a page reached by a personal link or code;
//   redirect — only sends elsewhere (checked where it lands, no screenshot); auth — signing in.
// role: owner | admin | artist | staff | superadmin (BizControl), customer (BizFind account), guest (nobody signed in).
import { APPOINTMENTS, CLIENTS, PAY_REQUEST_ID, STUDIO } from "./data.mjs";

const A = APPOINTMENTS[7].id, CL = CLIENTS[0].id, S = STUDIO.id, SLUG = STUDIO.slug;
const DEMO_ID = "00000000-0000-4000-8000-00000000d000";              // a record the stand-in has no answer for

const web = (route, role, kind = "page", url = route, extra = {}) => ({ app: "web", route, url, role, kind, ...extra });
const bf = (route, role, kind = "page", url = route, extra = {}) => ({ app: "bizfind", route, url, role, kind, ...extra });

export const ROUTES = [
    // ── BizControl — the business (owner unless said) ──
    web("/", "owner", "redirect", "/", { to: "/calendar" }),
    web("/dashboard", "owner"),
    web("/calendar", "owner"),
    web("/pos", "owner"),
    web("/clients", "owner"),
    web("/clients/[id]", "owner", "dynamic", `/clients/${CL}`),
    web("/clients/analytics", "owner"),
    web("/clients/club", "owner", "redirect", "/clients/club", { to: "/clients?tab=club" }),
    web("/clients/lucky", "owner"),
    web("/clients/lucky/[id]", "owner", "dynamic", `/clients/lucky/${DEMO_ID}`),
    web("/clients/lucky/[id]/show", "owner", "dynamic", `/clients/lucky/${DEMO_ID}/show`),
    web("/clients/marketing-optouts", "owner"),
    web("/team", "owner"),
    web("/team/payroll", "owner", "redirect", "/team/payroll", { to: "/team?tab=pay" }),
    web("/business", "owner"),
    web("/services", "owner"),
    web("/products", "owner"),
    web("/payments", "owner"),
    web("/invoices", "owner"),
    web("/expenses", "owner"),
    web("/obligations", "owner"),
    web("/gift-cards", "owner"),
    web("/wallet", "owner"),
    web("/wait-list", "owner"),
    web("/classes", "owner"),
    web("/classes/settings", "owner"),
    web("/broadcasts", "owner"),
    web("/message-templates", "owner"),
    web("/calls", "owner"),
    web("/analytics/business", "owner"),
    web("/activity", "owner"),
    web("/automation", "owner"),
    web("/billing", "owner"),
    web("/export", "owner"),
    web("/migration", "owner"),
    web("/help", "owner"),
    web("/settings/email", "owner"),
    web("/settings/health-form", "owner"),
    web("/health-declarations/[id]", "owner", "dynamic", `/health-declarations/${DEMO_ID}`),
    web("/integrations/google-calendar", "owner"),
    web("/onboarding", "owner"),
    web("/suspended", "owner"),
    web("/booking-requests", "owner", "redirect", "/booking-requests", { to: "/dashboard" }),
    web("/leads", "owner", "redirect", "/leads", { to: "/dashboard" }),
    web("/setup", "owner", "redirect", "/setup", { to: "/dashboard" }),
    web("/overview", "owner", "redirect", "/overview", { to: "/dashboard" }),
    // ── BizControl — a worker ──
    web("/my-shifts", "artist"),
    // ── BizControl — the platform (superadmin) ──
    web("/admin", "superadmin"),
    web("/admin/studios/[id]", "superadmin", "dynamic", `/admin/studios/${S}`),
    web("/admin/crm", "superadmin"),
    web("/admin/whatsapp", "superadmin"),
    web("/admin/plans", "superadmin"),
    web("/admin/packages", "superadmin"),
    web("/admin/modules", "superadmin"),
    web("/admin/business-types", "superadmin"),
    web("/admin/business-import", "superadmin"),
    web("/admin/email-center", "superadmin"),
    web("/admin/messages", "superadmin"),
    web("/admin/leads", "superadmin"),
    web("/admin/invoice-scans", "superadmin"),
    web("/admin/migrations", "superadmin"),
    web("/admin/platform-analytics", "superadmin"),
    web("/admin/review-reports", "superadmin"),
    web("/admin/wallet", "superadmin"),
    web("/admin/hero-slides", "superadmin", "redirect", "/admin/hero-slides", { to: "/admin?tab=bizfind" }),
    // ── BizControl — signing in ──
    web("/login", "guest", "auth"),
    web("/forgot-password", "guest", "auth"),
    web("/set-password", "guest", "auth"),
    web("/auto-login", "guest", "token", "/auto-login?code=SANDBOX&next=/dashboard"),
    // ── BizControl — public pages and personal links (nobody signed in) ──
    web("/accessibility", "guest"),
    web("/explore", "guest"),
    web("/profile/[slug]", "guest", "dynamic", `/profile/${SLUG}`),
    web("/book/[slug]", "guest", "dynamic", `/book/${SLUG}`),
    web("/s/[slug]", "guest", "dynamic", `/s/${SLUG}`),
    web("/gift/[studioId]", "guest", "dynamic", `/gift/${S}`),
    web("/join/[studioId]", "guest", "dynamic", `/join/${S}`),
    web("/pay/[appointmentId]", "guest", "token", `/pay/${A}`),
    web("/pay/r/[id]", "guest", "token", `/pay/r/${PAY_REQUEST_ID}`),
    web("/receipt/[id]", "guest", "token", `/receipt/${DEMO_ID}`),
    web("/health/[token]", "guest", "token", "/health/SANDBOX-TOKEN"),
    web("/optout/[token]", "guest", "token", "/optout/SANDBOX-TOKEN"),
    web("/clock/[code]", "guest", "token", "/clock/SANDBOX"),
    // ── BizFind ──
    bf("/", "guest"),
    bf("/explore", "guest"),
    bf("/c/[type]", "guest", "dynamic", "/c/tattoo"),
    bf("/c/[type]/[city]", "guest", "dynamic", "/c/tattoo/tel-aviv"),
    bf("/b/[slug]", "guest", "dynamic", `/b/${SLUG}`),
    bf("/b/[slug]/book", "guest", "dynamic", `/b/${SLUG}/book`),
    bf("/b/[slug]/classes", "guest", "dynamic", `/b/${SLUG}/classes`),
    bf("/b/[slug]/checkin", "guest", "dynamic", `/b/${SLUG}/checkin`),
    bf("/booking/[token]", "guest", "token", "/booking/SANDBOX-TOKEN"),
    bf("/me", "customer"),
    bf("/me/bookings", "customer"),
    bf("/me/business/[slug]", "customer", "dynamic", `/me/business/${SLUG}`),
    bf("/verify-email", "guest", "token", "/verify-email?token=SANDBOX"),
    bf("/for-business", "guest"),
    bf("/for-business/pricing", "guest"),
    bf("/for-business/register", "guest"),
    bf("/studio/login", "guest", "auth"),
    bf("/studio/dashboard", "guest", "redirect", "/studio/dashboard", { to: "/studio/login" }),
    bf("/app", "guest", "redirect", "/app", { to: "(the phone's app store)" }),
    bf("/privacy", "guest"),
    bf("/terms", "guest"),
    bf("/billing-terms", "guest"),
    bf("/support", "guest"),
];

// The same screens as another kind of user sees them — beyond the 104 (who sees what differs by role)
export const ROLE_VIEWS = [
    web("/calendar", "artist", "page", "/calendar", { view: "artist" }),
    web("/dashboard", "admin", "page", "/dashboard", { view: "admin" }),
    web("/calendar", "staff", "page", "/calendar", { view: "staff" }),
];

if (ROUTES.length !== 105) throw new Error(`routes.mjs: ${ROUTES.length} routes, expected 105`);
