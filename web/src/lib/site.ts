// The marketing site (www.biz-control.com for a visitor — app/(site)): its links and the live data it shows.
// Everything a visitor reads about plans and business types comes from the system itself, never typed here:
//   - plans and what each one includes: GET /api/marketplace/plans (the superadmin's plans — the same list BizFind's
//     pricing page reads), so a price or a feature changed in the superadmin shows here without a deploy;
//   - business types: GET /api/public/business-types (the one list).
// No numbers about the platform (businesses, bookings…) are shown — none are made up (the owner, 2026-12-25).
import { API_URL, BIZFIND_URL } from "@/lib/config";

// links a person follows (not calls the site makes) — the live address is the default, like BizFind's BIZCONTROL_URL
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.biz-control.com").replace(/\/$/, "");
export const BIZFIND = BIZFIND_URL || "https://find.biz-control.com";
export const JOIN_URL = `${BIZFIND}/for-business/register?plan=trial`;      // the one sign-up (BizFind's, free month)
export const LOGIN_URL = "/login?entry=business";
export const SUPPORT_EMAIL = "support@biz-control.com";
// BizControl in the App Store (live since 2026-10-10; Apple's lookup for com.bizcontrol.app)
export const APP_STORE_URL = "https://apps.apple.com/il/app/id6807552479";

export const LEGAL = {
    terms: `${BIZFIND}/terms`,
    privacy: `${BIZFIND}/privacy`,
    billing: `${BIZFIND}/billing-terms`,
    accessibility: "/accessibility",
    support: `${BIZFIND}/support`,
};

export type PlanFeature = { key: string; label: string; enabled: boolean; limit: number | null; period?: string | null; field_bound?: boolean };
export type Plan = { key: string; label: string; price_ils: number; days: number; is_trial: boolean; features: PlanFeature[] };
export type BusinessType = { key: string; label: string; icon?: string | null; color?: string | null; directory_only?: boolean };

// the server's address — production sets NEXT_PUBLIC_API_URL; the isolated test environment answers on its own
// local address (next.config's sandbox rule). Neither set → nothing is fetched and the page shows its plain text.
const API = API_URL || (/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(process.env.BIZCONTROL_SANDBOX_API_URL || "")
    ? (process.env.BIZCONTROL_SANDBOX_API_URL as string) : "");

async function getJSON<T>(path: string, fallback: T): Promise<T> {
    if (!API) return fallback;
    try {
        const res = await fetch(`${API}${path}`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(4000) });
        return res.ok ? ((await res.json()) as T) : fallback;
    } catch {
        return fallback;
    }
}

/** The management plans for sale, cheapest first (the free month first of all) */
export async function getPlans(): Promise<Plan[]> {
    const plans = await getJSON<Plan[]>("/api/marketplace/plans", []);
    return (Array.isArray(plans) ? plans : [])
        .filter(p => p && typeof p.key === "string")
        .sort((a, b) => Number(b.is_trial) - Number(a.is_trial) || a.price_ils - b.price_ils);
}

export async function getBusinessTypes(): Promise<BusinessType[]> {
    const types = await getJSON<BusinessType[]>("/api/public/business-types", []);
    return Array.isArray(types) ? types.filter(t => t && t.key && t.label) : [];
}

/** BizFind's own app links (the superadmin's "BizFind בחנויות") — null until it's in a store */
export async function getBizFindApp(): Promise<{ ios: string | null; android: string | null }> {
    return getJSON("/api/public/bizfind-app", { ios: null, android: null });
}

/** "₪119" — whole shekels, the way the plans are priced */
export const shekels = (n: number) => `₪${Math.round(n).toLocaleString("he-IL")}`;

/** A feature's line on a plan card: "עד 2 אנשי צוות" when it has a limit, else its label */
export function featureLine(f: PlanFeature): string {
    const periods: Record<string, string> = { monthly: "בחודש", daily: "ביום", weekly: "בשבוע", yearly: "בשנה" };
    const suffix = f.field_bound ? " (לפי תחום העסק)" : "";
    return (f.limit !== null ? `${f.label}: עד ${f.limit}${periods[f.period || ""] ? " " + periods[f.period || ""] : ""}` : f.label) + suffix;
}
