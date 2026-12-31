// The local stand-in for the server, for the isolated test environment — listens on this machine only (127.0.0.1)
// and answers from data.mjs. Never forwards anything anywhere. Every request is written down:
//   requests.jsonl — all of them; unmocked.jsonl — what it has no answer for (404, header x-sandbox: unmocked —
//   the screen that asked is marked "partial" in the route list, never hidden behind an empty answer);
//   writes.jsonl — every POST/PUT/PATCH/DELETE with its body (what a business action sends — flows.spec.ts).
// Nothing is kept between requests: a write is answered and forgotten.
// usage: node mock-api.mjs <port> <logDir>
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import * as D from "./data.mjs";

const PORT = Number(process.argv[2] || 4010);
const LOGS = process.argv[3] || path.resolve("sandbox-logs");
fs.mkdirSync(LOGS, { recursive: true });
const log = (file, row) => fs.appendFileSync(path.join(LOGS, file), JSON.stringify({ at: Date.now(), ...row }) + "\n");

function who(req) {                                       // the demo user behind the request's token (support.ts)
    const auth = req.headers.authorization || "";
    const token = auth.replace(/^Bearer\s+/i, "");
    try {
        const p = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
        return p.customer_id ? "customer" : p.role || "guest";
    } catch { return "guest"; }
}

const iso = (d) => new Date(d).toISOString();
const byId = (list, id) => list.find(x => x.id === id);
const WORKER = (role) => role === "artist" || role === "staff";

// ── answers: [method, path pattern, (match, ctx) => body] — first match wins ─────────────────────────────────────
const R = [];
const get = (re, fn) => R.push(["GET", re, fn]);

// who am I, the business, its plan
get(/^\/api\/auth\/me$/, (_, c) => {
    const u = D.USERS[c.role] || D.USERS.owner;
    return { ...u, studio_id: D.STUDIO.id, studio_name: D.STUDIO.name, phone: "0500000000", totp_enabled: false,
        email_verified: true, must_verify_email: false, locale: "he",
        permissions: Object.fromEntries(["settings", "receipts", "money", "team", "attendance", "clients", "reports"].map(k => [k, c.role !== "admin" || k === "attendance" || k === "team"])),
        worker_permissions: WORKER(c.role) ? D.ARTISTS.find(a => a.role === c.role).worker_permissions : null };
});
get(/^\/api\/auth\/studio-info$/, () => ({ ...D.STUDIO, plan: D.STUDIO.subscription_plan, trial: false, days_left: 380 }));
get(/^\/api\/modules\/me$/, () => D.MODULES);
get(/^\/api\/modules\/me\/upgrades$/, () => ({}));
get(/^\/api\/modules\/me\/usage$/, () => ([{ key: "whatsapp", label: "הודעות וואטסאפ", used: 120, limit: 1000, remaining: 880, resets_on: "2027-01-01" }]));
get(/^\/api\/studio-features\/me$|^\/api\/features\/me$/, () => ({}));
get(/^\/api\/public\/platform-theme$/, () => D.PLATFORM_THEME);
get(/^\/api\/studio\/upload\/terms$/, () => ({ terms: {}, example_service: null, business_type: D.STUDIO.business_type, show_service_icons: true }));
get(/^\/api\/studio\/automation$/, () => ({
    studio_name: D.STUDIO.name, calendar_start_hour: "09:00", calendar_end_hour: "20:00", self_booking_enabled: true,
    bit_link: "https://www.bitpay.co.il/app/me/demo", paybox_link: null, bank_name: "בנק הדמו", bank_branch: "001", bank_account: "000000",
    show_service_icons: true, gift_card_sales_enabled: true, default_locale: "he", reminder_2_hours_enabled: false,
    same_day_reminder_hour: 8, cancellation_free_days: 2, studio_address: "רחוב הדמו 1, תל אביב", income_tax_percent: 10,
    social_security_percent: 5, whatsapp_provider: null,
}));

// the team
get(/^\/api\/users\/artists$/, () => D.ARTISTS);
get(/^\/api\/users\/artists\/seats$/, () => ({ used: D.ARTISTS.length, limit: null, left: null }));
get(/^\/api\/users\/artists\/manager-permissions$/, () => ({ settings: false, receipts: false, money: false, team: false, attendance: true }));

// the calendar
get(/^\/api\/appointments\/version$/, () => ({ version: "sandbox-1" }));
get(/^\/api\/appointments\/pending-deposits$/, () => D.APPOINTMENTS.filter(a => a.deposit_amount_cents > 0 && !a.payment_verified_at)
    .map(a => ({ ...a, appointment_id: a.id })));
get(/^\/api\/appointments\/([0-9a-f-]{36})$/, (m) => byId(D.APPOINTMENTS, m[1]) || null);
get(/^\/api\/appointments$/, (_, c) => {
    const client = c.query.get("client_id");
    return client ? D.APPOINTMENTS.filter(a => a.client_id === client) : D.APPOINTMENTS;
});
get(/^\/api\/tasks$/, () => D.TASKS);
get(/^\/api\/classes\/sessions$/, () => []);                      // a tattoo studio — no group classes this week
get(/^\/api\/clients\/([0-9a-f-]{36})\/photos$/, () => []);
get(/^\/api\/studio\/features\/me$/, () => ({}));
get(/^\/api\/admin\/crm\/customers$/, () => []);
// the WhatsApp center: BizControl's number sending through Meta, a business's number still waiting for a test
const waChecks = (ok) => [["connected", "המספר פעיל ב-Meta"], ["webhook", "Meta מדווחת לנו על מסירה"], ["templates", "התבניות ההכרחיות מאושרות"], ["test", "הודעת בדיקה הגיעה לטלפון"]]
    .map(([key, label]) => ({ key, label, ok: ok || key !== "test", detail: "" }));
const waTemplates = [["code", "קוד אימות", "", "APPROVED"], ["appt_confirmed", "אישור תור", "היי {client}, התור שלך ב{business} נקבע בהצלחה לתאריך {date} בשעה {time}. נתראה!", "APPROVED"],
    ["appt_reminder", "תזכורת לתור", "היי {client}, תזכורת לתור שלך ב{business} בתאריך {date} בשעה {time}. נתראה!", "PENDING"], ["receipt", "קבלה", "היי {client}, הקבלה על התשלום שלך ב{business} מוכנה לצפייה: {link} תודה!", null]]
    .map(([key, label, text, status]) => ({ key, label, lang: "he", text, status, reason: null, ready: status === "APPROVED", moved_to: null }));
const waNumber = (id, studio, on) => ({ id, studio_id: studio ? D.STUDIO.id : null, studio_name: studio ? D.STUDIO.name : null, waba_id: "100000000000001", phone_number_id: `20000000000000${id}`,
    own_token: false, active: on, checked_at: "2026-12-01T08:00:00Z", last_error: null, checks: waChecks(on), templates: waTemplates,
    wordings: [{ name: "bc_w_1", label: "תזכורת יום לפני", text: "הודעה מ-*{{1}}*\n\nהיי {{2}} 👋\nמזכירים שמחר יש לך תור ל{{3}}\n📅 {{4}} בשעה {{5}}\nמחכים לך! 🙏\n\n—\nיש שאלות? אפשר לפנות ל{{6}}: {{7}}\n🤖 הודעה אוטומטית ממערכת ההודעות של BizControl. אין להשיב להודעה זו.", count: 60, status: "APPROVED", reason: null, moved_to: null, ready: true },
        { name: "bc_w_2", label: "הוראות טיפול אחרי התור", text: "היי {{1}}, לשטוף בעדינות פעמיים ביום ולמרוח שכבה דקה.", count: 22, status: null, reason: null, moved_to: null, ready: false }],
    state: { display_phone_number: "+972 50-000-000" + id, verified_name: studio ? D.STUDIO.name : "BizControl", status: "CONNECTED", quality_rating: "GREEN", limit: "TIER_250", name_status: "APPROVED", verification: "verified" } });
get(/^\/api\/admin\/whatsapp$/, () => ({ secrets: { token: true, app_secret: true, verify_token: false }, webhook_url: "https://api.example.com/api/webhook/whatsapp-cloud", webhook_at: "2026-12-01T08:00:00Z", webhook_connected: false,
    green_off: false, platform_serves: false, stopped: false, numbers: [waNumber("1", false, true), waNumber("2", true, false)],
    businesses: [{ id: D.STUDIO.id, name: D.STUDIO.name, sent_30d: 120, provider: "green" }, { id: "b2", name: "מספרת הדמו", sent_30d: 14, provider: "green_platform" }],
    coverage: [{ kind: "1day", label: "תזכורת יום לפני", count: 60, template: "appt_reminder", marketing: false, by_email: false }, { kind: "aftercare", label: "הוראות טיפול אחרי התור", count: 22, template: null, marketing: false, by_email: false }, { kind: "broadcast", label: "תפוצה", count: 9, template: null, marketing: true, by_email: false }],
    readiness: [["platform", "המספר של BizControl עובר דרך Meta", true, ""], ["numbers", "כל המספרים הפעילים תקינים", true, ""], ["codes", "קוד אימות אמיתי הגיע ללקוח", true, ""], ["confirmations", "אישור תור אמיתי הגיע ללקוח", false, ""],
        ["reminders", "תזכורת אמיתית הגיעה ללקוח", false, ""], ["businesses", "כל העסקים ששולחים הודעות עברו", false, `${D.STUDIO.name}, מספרת הדמו`], ["kinds", "לכל סוגי ההודעות יש תבנית מאושרת או החלטה לשלוח במייל", false, "הוראות טיפול אחרי התור"], ["failures", "פחות מ-5% כשלים בשבוע האחרון", true, "0/8"]]
        .map(([key, label, ok, detail]) => ({ key, label, ok, detail })) }));
get(/^\/api\/admin\/whatsapp\/deliveries$/, () => ({ week: { delivered: 5, read: 2, failed: 1 }, rows: [
    { id: "d1", label: "תזכורת לתור", phone_tail: "4567", is_test: true, status: "delivered", error_text: null, created_at: "2026-12-01T08:00:00Z", studio_name: D.STUDIO.name },
    { id: "d2", label: "קוד אימות", phone_tail: "1122", is_test: false, status: "failed", error_text: "ההודעה לא ניתנת למסירה (Meta 131026)", created_at: "2026-12-01T07:00:00Z", studio_name: null }] }));
get(/^\/api\/services$/, () => D.SERVICES);
get(/^\/api\/services\/aftercare-templates$/, () => []);
get(/^\/api\/locations$/, () => []);
get(/^\/api\/staff\/clock-status$/, () => ({ clock_in_needed: false, clocked_in: false }));
get(/^\/api\/nfc\/presence$/, () => []);

// clients
get(/^\/api\/clients\/counts$/, () => ({ total: D.CLIENTS.length, club_members: D.CLIENTS.filter(c => c.is_club_member).length }));
get(/^\/api\/clients\/club\/stats$/, () => ({ members: 6, points_outstanding: 540, joined_this_month: 2, redeemed_this_month: 120 }));
get(/^\/api\/clients\/club\/leaderboard$/, () => ({
    payers: D.CLIENTS.slice(0, 5).map(c => ({ ...c, client_id: c.id })), visitors: D.CLIENTS.slice(5, 10).map(c => ({ ...c, client_id: c.id })) }));
get(/^\/api\/clients\/([0-9a-f-]{36})$/, (m) => {
    const c = byId(D.CLIENTS, m[1]);
    return c ? { ...c, appointments: D.APPOINTMENTS.filter(a => a.client_id === c.id), payments: D.PAYMENTS.filter(p => p.client_id === c.id) } : null;
});
get(/^\/api\/clients$/, (_, c) => {
    const q = (c.query.get("q") || "").trim();
    return q ? D.CLIENTS.filter(x => x.full_name.includes(q) || x.phone.includes(q)) : D.CLIENTS;
});
get(/^\/api\/customer-club\/birthday-status$/, () => ({ clients: D.CLIENTS.slice(0, 2).map(c => ({ ...c, client_id: c.id, sent: false })) }));
get(/^\/api\/coupons\/for-client\//, () => ({ coupons: [] }));
get(/^\/api\/coupons$/, () => ({ coupons: [], birthday: { issued: 0, active: 0, uses: 0, paid_cents: 0, discount_cents: 0 },
    by_category: [], by_source: [], totals: { uses: 0, paid_cents: 0, discount_cents: 0, clicks: 0 }, studio_slug: D.STUDIO.slug }));
get(/^\/api\/coupons\/validate$/, () => ({ valid: true, discount_percent: 10, code: "DEMO10", min_amount_cents: null }));

// the dashboard
const todays = D.APPOINTMENTS.filter(a => a.starts_at.slice(0, 10) === D.TODAY || iso(a.starts_at).startsWith("2026-12-16"));
get(/^\/api\/dashboard\/overview$/, () => ({
    first_name: "דנה", cover_url: null,
    revenue: { month_cents: 1845000, month_change_pct: 12, month_days: [], days: [], last_30_cents: 2310000, last_30_change_pct: 8 },
    club_month: { points_cents: 12000, with_points_cents: 1857000 },
    appointments: { today: todays.map(a => ({ id: a.id, starts_at: a.starts_at, ends_at: a.ends_at, client_name: a.client_name, title: a.title,
        artist_name: a.artist_name, status: a.status })), today_count: todays.length, today_change_pct: null },
    leads: { last_7: D.LEADS.length, last_7_change_pct: null, recent: D.LEADS },
}));
get(/^\/api\/dashboard\/daily-payments$/, () => todays.map(a => ({ ...a, appointment_id: a.id })));
get(/^\/api\/dashboard\/occupancy$/, () => ({ today: { percent: 55, count: 3 }, this_week: { percent: 48, count: 12 },
    last_week: { percent: 41, count: 10 }, this_month: { percent: 45, count: 38 }, last_month: { percent: 39, count: 33 } }));
get(/^\/api\/dashboard\/today-revenue$/, () => ({ total_today_cents: 25000, appointments_today_cents: 25000, deposits_today_cents: 0,
    earlier_appointments_cents: 0, other_payments_cents: 0, pos_revenue_cents: 0, refunds_cents: 0, deposits_today: [], pos_sales_today: [], date: D.TODAY }));
get(/^\/api\/dashboard\/pending-payments$/, () => D.APPOINTMENTS.filter(a => a.remaining_cents > 0).slice(0, 3).map(a => ({ ...a, appointment_id: a.id })));
get(/^\/api\/dashboard\/pending-gift-cards$/, () => []);
get(/^\/api\/dashboard\/loyalty-stats$/, () => ({ members: 6, points_outstanding: 540, points_given_month: 210, points_used_month: 120 }));
get(/^\/api\/viki$/, () => ({ suggestions: [
    { key: "deposits", tone: "warn", text: "2 מקדמות ממתינות לתורים של מחר — אלכסנדר ותמר.", action: { label: "טפל עכשיו", href: "/dashboard#pending-deposits" } },
    { key: "free-slot", tone: "tip", text: "יש חלון פנוי מחר ב-15:00 — אפשר להציע אותו לרשימת ההמתנה.", action: { label: "לרשימת ההמתנה", href: "/wait-list" } },
], more: 0, summary: null, week: null, ahead: null, bizfind: null }));

// money
get(/^\/api\/payments$/, () => D.PAYMENTS);
get(/^\/api\/pos\/history$/, () => []);
get(/^\/api\/products\/?$/, () => D.PRODUCTS);
get(/^\/api\/products\/sales-history$/, () => []);
get(/^\/api\/payment-requests$/, () => []);
get(/^\/api\/payment-requests\/card$/, () => ({ card: false, bit: false, max_installments: 3, team_max: 3, min_cents: 500, setup: null }));
// a link to pay, as the client opens it (/pay/r/<id>) — one fixed demo request
get(new RegExp(`^/api/public/payment-request/${D.PAY_REQUEST_ID}$`), () => ({
    status: "waiting", business_name: D.STUDIO.name, logo_url: null, client_first_name: "יעל", title: "קעקוע", items: [],
    discount_cents: 0, base_cents: 120000, coupon: { code: "DEMO10", percent: 10, discount_cents: 12000 }, points_cents: 2000,
    amount_cents: 106000, bit_link: "https://www.bitpay.co.il/app/me/demo", paybox_link: null, bank_name: "בנק הדמו",
    bank_branch: "001", bank_account: "000000", reported: false, has_proof: false, locale: "he", installments: 1, card: null }));
// a deposit's payment page, as the client opens it (/pay/<appointment>) — the appointment with a deposit
get(/^\/api\/public\/payment\/([0-9a-f-]{36})$/, (m) => {
    const a = byId(D.APPOINTMENTS, m[1]);
    return a ? { id: a.id, client_name: a.client_name, appointment_title: a.title, starts_at: a.starts_at,
        deposit_amount_cents: a.deposit_amount_cents || 20000, bit_link: "https://www.bitpay.co.il/app/me/demo", paybox_link: null,
        bank_name: "בנק הדמו", bank_branch: "001", bank_account: "000000", theme_primary_color: D.PLATFORM_THEME.primary,
        theme_secondary_color: D.PLATFORM_THEME.secondary, logo_filename: null, payment_sent: false, payment_verified: false,
        has_proof: false, locale: "he", card: null } : null;
});
get(/^\/api\/invoices$/, () => ({ items: [], total: 0 }));
get(/^\/api\/invoices\/series$/, () => ({ receipt: { label: "קבלה", next_number: 1001 }, tax_invoice_receipt: { label: "חשבונית מס קבלה", next_number: 501 } }));
get(/^\/api\/email-center\/studio$/, () => ({ reply_to_email: "owner@demo.test", business_signature: "סטודיו דמו", email_confirmation_enabled: true,
    email_reminder_enabled: true, email_deposit_approved_enabled: true, email_reschedule_enabled: true, email_cancel_enabled: true,
    email_post_payment_enabled: true, email_birthday_enabled: false, email_club_invite_enabled: false, email_receipt_enabled: true }));
get(/^\/api\/email-center\/(studio\/stats|stats|system\/stats)$/, () => ({ total: 42, sent: 41, failed: 1, success_rate: 97.6,
    by_template: [{ template_key: "appointment_confirmation", cnt: 20 }, { template_key: "appointment_reminder", cnt: 18 }], by_studio: [], by_month: [] }));
get(/^\/api\/email-center\/(studio\/logs|logs|system\/logs)$/, () => ({ items: [], total: 0 }));
get(/^\/api\/email-center\/system$/, () => ({ provider: "resend", api_key_masked: "••••", domain: "demo.test", system_email: "system@demo.test",
    notification_email: "appointments@demo.test", support_email: "support@demo.test", reply_email_default: "support@demo.test",
    email_sending_enabled: true, marketing_emails_enabled: true, appointment_emails_enabled: true, invoice_emails_enabled: true }));
get(/^\/api\/invoices\/settings$/, () => ({ business_name: D.STUDIO.name, business_number: "000000000", dealer_type: "exempt", next_number: 1001 }));
get(/^\/api\/expenses$/, () => []);
get(/^\/api\/obligations$/, () => []);
get(/^\/api\/gift-cards$/, () => []);
get(/^\/api\/gift-cards\/page-views$/, () => ({ last_7_days: 4, last_30_days: 19, total: 61 }));

// people and messages
get(/^\/api\/leads$/, () => D.LEADS);
get(/^\/api\/leads\/new-count$/, () => ({ count: 1 }));
get(/^\/api\/notifications$/, () => D.NOTIFICATIONS);
get(/^\/api\/notifications\/unread-count$/, () => ({ count: 1 }));
get(/^\/api\/broadcasts$/, () => []);
get(/^\/api\/wait-list$/, () => []);
get(/^\/api\/lucky-club\/draws$/, () => []);
get(/^\/api\/requests$/, () => ({ mine: [], incoming: [], approvals: [] }));
get(/^\/api\/schedule\/week$/, (_, c) => ({ start: c.query.get("start") || "2026-12-13", days: [], shifts: [], published: true }));
get(/^\/api\/tutorial/, () => ({}));
get(/^\/api\/push\//, () => ({}));

// the platform (superadmin)
get(/^\/api\/admin\/studios$/, () => [{ ...D.STUDIO, owner_email: D.USERS.owner.email, users_count: 4, clients_count: D.CLIENTS.length, created_at: "2026-06-01T00:00:00Z" }]);
get(/^\/api\/admin\/studios\/([0-9a-f-]{36})$/, () => ({ ...D.STUDIO, owner_email: D.USERS.owner.email, users: D.ARTISTS }));
get(/^\/api\/admin\/platform-settings$/, () => ({}));
get(/^\/api\/admin\/business-types$/, () => []);

// BizFind
get(/^\/api\/marketplace\/categories$/, () => [{ key: "tattoo", label: "קעקועים", count: 1 }, { key: "barber", label: "מספרות", count: 0 }]);
get(/^\/api\/marketplace\/cities$/, () => [{ name: "תל אביב", count: 1 }]);
get(/^\/api\/marketplace\/areas$/, () => []);
get(/^\/api\/marketplace\/hero-slides$/, () => []);
// the plans as the public list shows them (the marketing site and BizFind's pricing page) — demo prices
const F = (key, label, enabled = true, limit = null) => ({ key, label, enabled, limit });
get(/^\/api\/marketplace\/plans$/, () => [
    { key: "trial", label: "חודש ראשון חינם", price_ils: 0, days: 30, scope_bizcontrol: true, is_trial: true,
      features: [F("bizcontrol_calendar", "יומן BizControl"), F("bizcontrol_crm", "CRM לקוחות"), F("bizcontrol_automations", "אוטומציות ו-WhatsApp"),
          F("bizcontrol_pos", "קופה"), F("bizfind_listing", "פרופיל עסקי ב-BizFind"), F("trial_days", "ימי ניסיון", true, 14)] },
    { key: "starter", label: "עסק קטן", price_ils: 119, days: 30, scope_bizcontrol: true, is_trial: false,
      features: [F("bizcontrol_calendar", "יומן BizControl"), F("bizcontrol_crm", "CRM לקוחות"), F("bizcontrol_automations", "אוטומציות", false),
          F("bizcontrol_pos", "קופה", false), F("bizfind_listing", "פרופיל עסקי ב-BizFind"), F("max_artists", "מספר מקסימלי של אמנים", true, 2)] },
    { key: "pro", label: "פרו", price_ils: 249, days: 30, scope_bizcontrol: true, is_trial: false,
      features: [F("bizcontrol_calendar", "יומן BizControl"), F("bizcontrol_crm", "CRM לקוחות"), F("bizcontrol_automations", "אוטומציות ו-WhatsApp"),
          F("bizcontrol_pos", "קופה"), F("bizfind_listing", "פרופיל עסקי ב-BizFind"), F("max_artists", "מספר מקסימלי של אמנים", true, 5)] },
    { key: "enterprise", label: "חברה גדולה", price_ils: 449, days: 30, scope_bizcontrol: true, is_trial: false, features: [] },
]);
get(/^\/api\/public\/business-types$/, () => [{ key: "tattoo", label: "סטודיו לקעקועים" }]);
get(/^\/api\/public\/bizfind-app$/, () => ({ ios: null, android: null }));
get(/^\/api\/marketplace$/, () => ({ items: [D.LISTING], total: 1 }));
get(/^\/api\/marketplace\/reviews\/[^/]+$/, () => D.REVIEWS);
get(/^\/api\/marketplace\/classes\/[^/]+\/mine$/, () => []);
get(/^\/api\/marketplace\/([a-z0-9-]+)$/, (m) => (m[1] === D.STUDIO.slug ? D.LISTING : null));
get(/^\/api\/marketplace\/auth\/me$/, (_, c) => (c.role === "customer" ? { ...D.CUSTOMER, favorites: [D.STUDIO.slug] } : null));
get(/^\/api\/marketplace\/auth\/my-bookings$/, (_, c) => (c.role === "customer" ? [
    { id: "b1", starts_at: "2026-12-18T12:00:00+02:00", status: "scheduled", studio_name: D.STUDIO.name, studio_slug: D.STUDIO.slug,
      service_name: "ייעוץ", artist_name: "רון לוי", notes: null },
    { id: "b2", starts_at: "2026-11-20T15:00:00+02:00", status: "done", studio_name: D.STUDIO.name, studio_slug: D.STUDIO.slug,
      service_name: "פירסינג", artist_name: "מאיה ברק", notes: null },
] : null));
get(/^\/api\/marketplace\/auth\/my-businesses$/, (_, c) => (c.role === "customer" ? [{ client_id: D.CLIENTS[1].id, studio_id: D.STUDIO.id,
    studio_name: D.STUDIO.name, studio_slug: D.STUDIO.slug, logo_url: null, cover_url: null, loyalty_points: 85, is_club_member: true,
    visit_count: 3, photo_count: 0, last_visit_at: "2026-11-20T15:00:00+02:00" }] : null));
get(/^\/api\/marketplace\/auth\/favorites$/, (_, c) => (c.role === "customer" ? [{ slug: D.STUDIO.slug, name: D.STUDIO.name,
    city: "תל אביב", logo_url: null, primary_color: "#62a369" }] : null));
get(/^\/api\/marketplace\/auth\/my-waitlist$/, (_, c) => (c.role === "customer" ? [{ id: "w1", status: "waiting", studio_name: D.STUDIO.name,
    studio_slug: D.STUDIO.slug, notes: "כל יום חמישי אחה״צ", created_at: "2026-12-10T10:00:00+02:00", notified_at: null }] : null));
get(/^\/api\/marketplace\/auth\/(my-invoices|my-photos)$/, (_, c) => (c.role === "customer" ? [] : null));

// ── the server ─────────────────────────────────────────────────────────────────────────────────────────────────────
let created = 0;
function written(method, p, body) {                       // a write — answered, never kept
    created += 1;
    const id = `00000000-0000-4000-9000-${String(created).padStart(12, "0")}`;
    if (p === "/api/payment-requests") return { id, amount_cents: body.amount_cents ?? 0, link: `http://localhost/pay/r/${id}` };
    if (p === "/api/pos/checkout") return { id, client_id: body.client_id ?? null, client_name: null, cashier_name: D.USERS.owner.display_name,
        total_cents: 0, discount_cents: body.discount_cents ?? 0, method: body.method, status: "paid", notes: null, items: [], points_earned: 0,
        created_at: new Date(D.NOW).toISOString() };
    if (method === "DELETE") return null;
    return { id, ...body };
}

const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
    const p = url.pathname.replace(/\/+$/, "") || "/";
    res.setHeader("Access-Control-Allow-Origin", "*");          // BizFind's browser asks from its own local port
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    if (p === "/__sandbox/health") { res.writeHead(200, { "content-type": "application/json" }); return res.end('{"ok":true}'); }

    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
        const role = who(req);
        const send = (status, body, extra = {}) => {
            res.writeHead(status, { "content-type": "application/json", ...extra });
            res.end(body === undefined ? "" : JSON.stringify(body));
        };
        log("requests.jsonl", { method: req.method, path: p, query: url.search, role, referer: req.headers.referer || null });
        if (req.method !== "GET") {
            let body = {};
            try { body = raw ? JSON.parse(raw) : {}; } catch { body = { _raw: raw.slice(0, 2000) }; }
            log("writes.jsonl", { method: req.method, path: p, query: url.search, role, body });
            const out = written(req.method, p, body);
            return out === null ? send(204, undefined) : send(req.method === "POST" ? 201 : 200, out);
        }
        for (const [method, re, fn] of R) {
            const m = method === req.method && p.match(re);
            if (!m) continue;
            const body = fn(m, { role, query: url.searchParams });
            if (body === null) return send(role === "guest" && p.includes("/auth/") ? 401 : 404, { detail: "sandbox: none" });
            return send(200, body);
        }
        log("unmocked.jsonl", { method: req.method, path: p, query: url.search, role, referer: req.headers.referer || null });
        send(404, { detail: "sandbox: not mocked" }, { "x-sandbox": "unmocked" });
    });
});
server.listen(PORT, "127.0.0.1", () => console.log(`[sandbox] mock API on http://127.0.0.1:${PORT} — logs in ${LOGS}`));
