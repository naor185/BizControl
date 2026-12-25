// Synthetic data for the isolated test environment — a made-up business, its people and a week of work. Every name,
// phone and amount is invented; nothing here comes from a real business. "Now" is fixed (NOW) so every screenshot of
// a run looks the same; the browser's clock is set to it too (support.ts).
export const NOW = "2026-12-16T11:00:00+02:00";            // a Wednesday, 11:00 Israel time
export const TODAY = "2026-12-16";

const at = (day, hm) => new Date(`2026-12-${String(day).padStart(2, "0")}T${hm}:00+02:00`).toISOString();
const ago = (days) => new Date(new Date(NOW).getTime() - days * 86400000).toISOString();

export const STUDIO = {
    id: "00000000-0000-4000-8000-000000000001", name: "סטודיו דמו", slug: "demo-studio", business_type: "tattoo",
    subscription_plan: "enterprise", plan_expires_at: "2027-12-31T00:00:00Z", logo_url: null, is_active: true,
};

// The five kinds of user of BizControl (the ck_users_role constraint) — and a BizFind customer (support.ts)
export const USERS = {
    owner:      { id: "00000000-0000-4000-8000-0000000000a1", role: "owner",      display_name: "דנה כהן",     email: "owner@demo.test",  calendar_color: "#3b82f6" },
    admin:      { id: "00000000-0000-4000-8000-0000000000a2", role: "admin",      display_name: "יוסי מזרחי",  email: "admin@demo.test",  calendar_color: "#8b5cf6" },
    artist:     { id: "00000000-0000-4000-8000-0000000000a3", role: "artist",     display_name: "רון לוי",     email: "artist@demo.test", calendar_color: "#10b981" },
    staff:      { id: "00000000-0000-4000-8000-0000000000a4", role: "staff",      display_name: "מאיה ברק",    email: "staff@demo.test",  calendar_color: "#ec4899" },
    superadmin: { id: "00000000-0000-4000-8000-0000000000a5", role: "superadmin", display_name: "מנהל מערכת",  email: "super@demo.test",  calendar_color: "#64748b" },
};
export const ARTISTS = ["owner", "admin", "artist", "staff"].map(k => ({
    ...USERS[k], is_active: true, phone: "0500000000", pay_type: "commission", commission_rate: 40, created_at: ago(200),
    worker_permissions: k === "artist" || k === "staff" ? { all_calendars: false, payments: false, pos: k === "staff", clients: true } : null,
}));

export const CUSTOMER = {                                  // a BizFind account
    id: "00000000-0000-4000-8000-0000000000c1", first_name: "נועה", last_name: "דמו", full_name: "נועה דמו",
    phone: "0500000100", email: "customer@demo.test", city: "תל אביב", created_at: ago(90), favorites: ["demo-studio"],
};

const NAMES = ["יעל פרנקו", "נועה שגב", "איתן גולן", "שקד אלמוג", "דימה בר", "גל אביטן", "מיכל רוזן", "עומר דהן",
    "ליאור שמש", "תמר נחום", "אלכסנדר קרמר-וולקוביץ", "רונית"];
export const CLIENTS = NAMES.map((full_name, i) => ({
    id: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`, studio_id: STUDIO.id, full_name,
    phone: `0500000${String(i + 1).padStart(3, "0")}`, email: i % 3 === 0 ? `client${i + 1}@demo.test` : null,
    is_club_member: i % 2 === 0, loyalty_points: i % 2 === 0 ? 40 + i * 15 : 0, marketing_consent: i % 4 !== 3,
    birth_date: `199${i % 10}-0${(i % 9) + 1}-1${i % 9}`, notes: null, source: i % 3 ? "manual" : "bizfind",
    created_at: ago(30 + i * 9), visit_count: 1 + (i % 6), total_paid_cents: (2 + i) * 35000, last_visit_at: ago(i * 6),
}));
const C = i => CLIENTS[i];

export const SERVICES = [
    ["קעקוע", "קעקוע", 0, 80000, true], ["ייעוץ", "ייעוץ", 30, 0, false], ["ביקורת", "ביקורת", 0, 0, true],
    ["פירסינג", "פירסינג", 0, 15000, true], ["הליקס", "פירסינג", 0, 18000, true], ["טראגוס", "פירסינג", 0, 18000, true],
].map(([name, category, duration_minutes, price_cents, varies], i) => ({
    id: `00000000-0000-4000-8000-0000000002${String(i).padStart(2, "0")}`, studio_id: STUDIO.id, name, category,
    duration_minutes, duration_varies: varies, price_cents, deposit_amount_cents: name === "קעקוע" ? 20000 : 0,
    is_active: true, sort_order: i + 1, icon_mode: "auto", icon_key: null, staff_ids: [], description: null,
}));

let n = 0;
function appt(day, s, e, client, title, who, extra = {}) {
    const a = USERS[who];
    n += 1;
    return {
        id: `00000000-0000-4000-8000-0000000003${String(n).padStart(2, "0")}`, studio_id: STUDIO.id, title,
        starts_at: at(day, s), ends_at: at(day, e), status: "scheduled", client_id: client.id, client_name: client.full_name,
        client_phone: client.phone, client_loyalty_points: client.loyalty_points, artist_id: a.id, artist_name: a.display_name,
        artist_color: a.calendar_color, service_id: SERVICES.find(x => title.startsWith(x.name))?.id || null,
        total_price_cents: 0, paid_cents: 0, remaining_cents: 0, deposit_amount_cents: 0, payment_sent_at: null,
        payment_verified_at: null, notes: null, is_recurring: false, created_at: ago(5), created_by_name: "דנה כהן", ...extra,
    };
}
export const APPOINTMENTS = [
    // Tuesday 15.12 — six in a day
    appt(15, "09:00", "10:00", C(0), "קעקוע", "owner", { total_price_cents: 120000, remaining_cents: 120000 }),
    appt(15, "10:15", "11:00", C(1), "ייעוץ", "staff"),
    appt(15, "11:15", "12:00", C(2), "פירסינג + הליקס", "artist", { total_price_cents: 33000, deposit_amount_cents: 5000, payment_sent_at: ago(1) }),
    appt(15, "12:15", "13:45", C(3), "קעקוע", "owner", { total_price_cents: 80000, paid_cents: 80000, remaining_cents: 0, status: "done" }),
    appt(15, "14:00", "15:00", C(4), "ייעוץ", "artist"),
    appt(15, "16:00", "17:00", C(5), "פירסינג", "artist", { total_price_cents: 15000, paid_cents: 5000, remaining_cents: 10000 }),
    // Wednesday 16.12 (today)
    appt(16, "09:30", "10:30", C(6), "ביקורת", "owner", { status: "done" }),
    appt(16, "12:00", "15:00", C(7), "קעקוע", "owner", { total_price_cents: 150000, remaining_cents: 150000, deposit_amount_cents: 20000 }),
    appt(16, "16:00", "16:30", C(8), "ייעוץ", "artist"),
    // Thursday 17.12 — two at the same hours
    appt(17, "10:00", "14:00", C(10), "קעקוע", "owner", { total_price_cents: 200000, remaining_cents: 200000, deposit_amount_cents: 50000 }),
    appt(17, "11:00", "12:00", C(9), "טראגוס", "artist", { total_price_cents: 18000, remaining_cents: 18000, deposit_amount_cents: 5000, payment_sent_at: ago(0.5) }),
    appt(17, "09:00", "09:15", C(11), "פירסינג", "staff"),
];

export const TASKS = [
    { id: "00000000-0000-4000-8000-000000000401", title: "ניקיון סטודיו", date: "2026-12-13", start_time: null, end_time: null,
      color: "#10b981", recurrence_type: "weekly", is_recurring: true, done: false, kind: "task", locks: false, assignee_id: null },
    { id: "00000000-0000-4000-8000-000000000402", title: "הפסקה", date: "2026-12-15", start_time: "13:45", end_time: "14:00",
      color: "#64748b", recurrence_type: "none", is_recurring: false, done: false, kind: "break", locks: true, assignee_id: null },
];

export const PAYMENTS = [
    [3, 80000, "credit_card", "payment", 1], [5, 5000, "bit", "deposit", 2], [0, 20000, "cash", "deposit", 3],
    [6, 25000, "cash", "payment", 0], [2, 5000, "bit", "deposit", 1], [1, 30000, "bank_transfer", "payment", 8],
].map(([ci, amount_cents, method, type, d], i) => ({
    id: `00000000-0000-4000-8000-0000000005${String(i).padStart(2, "0")}`, studio_id: STUDIO.id, client_id: C(ci).id,
    client_name: C(ci).full_name, appointment_id: null, amount_cents, currency: "ILS", method, type, status: "paid",
    notes: null, created_at: ago(d), appointment_title: "קעקוע",
}));

export const PRODUCTS = [
    ["משחת טיפול", 4500, 24], ["עגיל טיטניום", 6000, 40], ["סבון עדין", 3000, 12], ["תרסיס ניקוי", 3500, 0], ["כרית קירור", 2500, 7],
].map(([name, price_cents, stock_quantity], i) => ({
    id: `00000000-0000-4000-8000-0000000006${String(i).padStart(2, "0")}`, studio_id: STUDIO.id, name, price: price_cents / 100,
    price_cents, stock_quantity, is_active: true, category: i < 2 ? "טיפוח" : "ציוד", sku: `SKU-${i + 1}`, created_at: ago(60),
}));

export const LEADS = [
    { id: "00000000-0000-4000-8000-000000000701", full_name: "אורי דמו", phone: "0500000201", source: "bizfind", status: "new",
      message: "מתעניין בקעקוע קטן", created_at: ago(1), tags: ["קעקוע"] },
    { id: "00000000-0000-4000-8000-000000000702", full_name: "שירה דמו", phone: "0500000202", source: "website", status: "contacted",
      message: "פירסינג באוזן", created_at: ago(3), tags: [] },
];

export const NOTIFICATIONS = [
    { id: "00000000-0000-4000-8000-000000000801", type: "payment_request", title: "דיווח על תשלום בקישור",
      body: "איתן גולן — ₪330", action_url: "/dashboard#payment-requests", is_read: false, created_at: ago(0.2) },
    { id: "00000000-0000-4000-8000-000000000802", type: "new_booking", title: "תור חדש מ-BizFind",
      body: "תמר נחום — ייעוץ, יום חמישי", action_url: "/calendar", is_read: true, created_at: ago(1) },
];

export const MODULES = Object.fromEntries([
    "analytics", "attendance", "broadcasts", "calendar", "classes", "coupons", "crm", "customer_club", "gift_cards",
    "lucky_club", "migration", "obligations", "pos", "products", "services", "wait_list", "wallet", "payments", "whatsapp",
    "email", "ocr", "ai_assistant", "ai_auto_tag", "online_booking", "marketplace", "employee_mgmt", "expenses", "invoices",
    "team_management", "health", "calls", "leads", "multi_location",
].map(k => [k, true]));

// The superadmin's theme. Live: as the platform answers today (public endpoint), not invented. SANDBOX_THEME=chosen: the
// direction the owner chose (Deep Green, 2026-12-25) — as it will look once it is set in the superadmin at release.
const LIVE_THEME = {
    primary: "#62cfe4", secondary: "#a6d4f7", accent: "#f59e0b", background: "#f8fafc", surface: "#ffffff", text: "#0f172a",
    text_muted: "#64748b", heading_font: "Varela Round", body_font: "Varela Round",
};
const CHOSEN_THEME = {
    primary: "#176b60", secondary: "#0f4c44", accent: "#f59e0b", background: "#f7f9f8", surface: "#ffffff", text: "#1c2321",
    text_muted: "#5a6561", heading_font: "Assistant", body_font: "Assistant",
};
export const PLATFORM_THEME = {
    ...(process.env.SANDBOX_THEME === "chosen" ? CHOSEN_THEME : LIVE_THEME),
    bizfind: { background: "#ffffff", cards: "#ffffff", text: "#000000", text_muted: "#000000", buttons: "#62a369",
        heading_font: "Varela Round", body_font: "Varela Round", hero_badge: "גלה עסקים סביבך", hero_title_dim: "כל מה שאתה מחפש,",
        hero_title: "קרוב אליך.", hero_subtitle: "ספרים, סטודיואים, ציפורניים, ספא ועוד — מצא וקבע תור בשניות" },
};

// a link to pay as the client opens it (/pay/r/<id>) — the one the stand-in knows
export const PAY_REQUEST_ID = "00000000-0000-4000-8000-00000000e001";

// BizFind's view of the business — its public profile (customers/src/app/b/[slug]: the Profile shape)
export const REVIEWS = [
    { id: "r1", client_name: "נ.", rating: 5, comment: "שירות מעולה ויחס אישי", created_at: ago(10) },
    { id: "r2", client_name: "א.", rating: 5, comment: "מקצועיים ונקיים", created_at: ago(22) },
    { id: "r3", client_name: "ש.", rating: 4, comment: "חוויה טובה", created_at: ago(40) },
];
export const LISTING = {
    id: STUDIO.id, business_id: STUDIO.id, slug: STUDIO.slug, name: STUDIO.name, business_type: "tattoo",
    business_type_label: "סטודיו לקעקועים", business_type_icon: "tattoo", logo_url: null, cover_url: null, primary_color: "#62a369",
    description: "סטודיו לקעקועים ופירסינג — עסק לדוגמה בסביבת הבדיקה.", city: "תל אביב", address: "רחוב הדמו 1, תל אביב",
    map_link: null, phone: "0500000999", whatsapp: "0500000999", instagram: null, hours: "א׳–ה׳ 10:00–19:00",
    portfolio_link: null, review_link_google: null, self_booking_enabled: true, has_classes: false,
    services: SERVICES.map(s => ({ id: s.id, name: s.name, duration_minutes: s.duration_minutes, duration_varies: s.duration_varies,
        price_ils: s.price_cents / 100, color: "#62a369", description: null, category: s.category })),
    artists: ARTISTS.slice(0, 3).map(a => ({ id: a.id, name: a.display_name })),
    reviews: REVIEWS, viewer: null, avg_rating: 4.7, review_count: REVIEWS.length, gallery: [], is_claimed: true, google_reviews: [],
    rating: 4.7, reviews_count: REVIEWS.length,
};
