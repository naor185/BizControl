"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown, TriangleAlert } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { isNativeApp } from "@/lib/platform";
import { IF_NOT_RENEWED } from "@/lib/planConsequences";
import UsageThisMonth from "@/components/UsageThisMonth";
import { BIZFIND_URL } from "@/lib/config";

import { intl, tx } from "@/lib/i18n";
type BillingStatus = {
    plan: string;
    is_active: boolean;
    plan_expires_at: string | null;
    has_active_subscription: boolean;
};

type Plan = {
    key: string;
    label: string;
    price_ils: number;
    period_days: number;
    purchasable_now: boolean;
    modules: { name: string; limit: string | null }[];
};

type StudioInfo = { subscription_plan: string; plan_label: string; plan_expires_at: string | null };

const COLLAPSED_MODULES = 8;
const EXPIRY_WARNING_DAYS = 14;

function fmtDate(iso: string | null) {
    return iso ? new Date(iso).toLocaleDateString(intl()) : "—";
}

function readBillingNotice(): string | null {
    try {
        return new URLSearchParams(window.location.search).get("billing");
    } catch {
        return null;
    }
}

// Subscription & billing: the current plan (with time left), what every plan we sell includes
// (read from the real plan/module tables), and the purchase / manage-subscription actions.
// A plan module's limit, from the server in Hebrew ("עד 400 לחודש") — in English when English is chosen.
const limitWords = (s: string) => intl() !== "en-GB" ? s
    : s.replace(/^עד (\d+) לחודש$/, "up to $1 a month").replace(/^עד (\d+) בסך הכול$/, "up to $1 in total");

export default function BillingContent() {
    const [status, setStatus] = useState<BillingStatus | null>(null);
    const [studio, setStudio] = useState<StudioInfo | null>(null);
    const [plans, setPlans] = useState<Plan[]>([]);
    const [loading, setLoading] = useState(true);
    const [redirecting, setRedirecting] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const [notice] = useState(readBillingNotice);
    // Apple/Google require in-app digital purchases to go through their own payment systems unless the
    // app never offers purchasing itself — so inside the native shell there is no working purchase or
    // portal action, only text pointing at the website. Determined client-side only (starts false) to
    // avoid an SSR/hydration mismatch (this component only renders after RequireAuth on the client).
    const [isNative] = useState(() => isNativeApp());
    const [now] = useState(() => Date.now());

    useEffect(() => {
        Promise.all([
            apiFetch<BillingStatus>("/api/billing/status"),
            apiFetch<StudioInfo>("/api/auth/studio-info"),
            apiFetch<Plan[]>("/api/billing/plans"),
        ])
            .then(([s, info, p]) => { setStatus(s); setStudio(info); setPlans(p); })
            .catch(() => setError(tx("לא ניתן לטעון את פרטי המנוי")))
            .finally(() => setLoading(false));
    }, []);

    async function go(path: string, key: string, body?: object) {
        setRedirecting(key);
        setError(null);
        try {
            const { url } = await apiFetch<{ url: string }>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined });
            window.location.href = url;
        } catch (e) {
            setError(e instanceof Error ? e.message : tx("שגיאה בחיבור לתשלום"));
            setRedirecting(null);
        }
    }

    if (loading) return <div className="h-40 bg-surface-muted animate-pulse rounded-card" />;

    const isTrial = status?.plan === "trial";
    const days = status?.plan_expires_at ? Math.ceil((new Date(status.plan_expires_at).getTime() - now) / 86_400_000) : null;
    // close to the end and not renewing by itself — the box below says what happens, and how to renew
    const warning = !!status && !status.has_active_subscription && days !== null && days >= 0 && days <= EXPIRY_WARNING_DAYS;

    return (
        <div className="space-y-5">
            {notice === "success" && (
                <div className="bg-success-soft text-success rounded-control px-4 py-3 text-sm">{tx("התשלום התקבל — המנוי מתעדכן ויופיע כאן בעוד רגע.")}</div>
            )}
            {notice === "canceled" && (
                <div className="bg-surface-muted text-ink-muted rounded-control px-4 py-3 text-sm">{tx("הרכישה בוטלה. אפשר לנסות שוב בכל עת.")}</div>
            )}
            {error && <div className="bg-danger-soft text-danger rounded-control px-4 py-3 text-sm">{error}</div>}

            {/* Current plan */}
            {status && (
                <div className="bg-surface-muted border border-line rounded-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                        <div className="text-xs text-ink-subtle mb-0.5">{tx("המנוי שלך")}</div>
                        <div className="font-bold text-ink">{tx(studio?.plan_label ?? status.plan)}</div>
                        <div className="text-sm text-ink-muted mt-0.5">
                            {status.plan_expires_at ? (
                                days !== null && days < 0
                                    ? tx("פג תוקף ב-{0}", { 0: fmtDate(status.plan_expires_at) })
                                    : tx("{0} עד {1} · {2}", { 0: isTrial ? tx("תקופת הניסיון מסתיימת") : tx("בתוקף"), 1: fmtDate(status.plan_expires_at), 2: days === 0 ? tx("היום") : tx("נשארו {0} ימים", { 0: days }) })
                            ) : tx("ללא תאריך תפוגה")}
                        </div>
                    </div>
                    {status.has_active_subscription && (
                        isNative ? null : (
                            <button
                                onClick={() => go("/api/billing/portal", "portal")}
                                disabled={redirecting === "portal"}
                                className="text-sm underline text-ink-muted hover:text-ink disabled:opacity-50"
                            >
                                {redirecting === "portal" ? tx("מעבר...") : tx("נהל מנוי / ביטול")}
                            </button>
                        )
                    )}
                </div>
            )}

            <UsageThisMonth />

            {/* the trial: renewing is open now, before it ends (the owner, 2026-10-15) */}
            {isTrial && !isNative && (
                <p className="text-sm text-ink-muted">
                    {tx("אתה בתקופת ניסיון. אפשר לחדש כבר עכשיו, גם לפני שהיא נגמרת")}
                    {plans.some(p => p.purchasable_now) ? tx(" — בחר מנוי מהרשימה למטה.")
                        : warning ? "." : tx(": WhatsApp 052-8518805 או ncbilutattoo@gmail.com")}
                </p>
            )}

            {/* Close to the end and not renewing by itself: say plainly what happens if it lapses */}
            {warning && status && (
                <div className="rounded-card border border-warning/25 bg-warning-soft p-4">
                    <div className="flex items-center gap-2 font-bold text-warning text-sm mb-2">
                        <TriangleAlert className="h-4 w-4 shrink-0" />
                        {tx("אם המנוי לא יחודש עד")} {fmtDate(status.plan_expires_at)}
                    </div>
                    <ul className="list-disc list-inside space-y-1.5 text-sm text-warning/90 leading-relaxed marker:text-warning">
                        {IF_NOT_RENEWED.map(line => <li key={line}>{tx(line)}</li>)}
                    </ul>
                    {!isNative && (
                        <p className="text-sm text-warning mt-3">{tx("לחידוש: WhatsApp 052-8518805 או ncbilutattoo@gmail.com")}</p>
                    )}
                </div>
            )}

            {/* What every plan includes — not in the app (Apple: no buying outside the app from inside it) */}
            {!isNative && <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {plans.map(plan => {
                    const isCurrent = status?.plan === plan.key;
                    const open = !!expanded[plan.key];
                    const shown = open ? plan.modules : plan.modules.slice(0, COLLAPSED_MODULES);
                    return (
                        <div key={plan.key} className={`rounded-card border p-5 flex flex-col ${isCurrent ? "border-ink-subtle" : "border-line"}`}>
                            <div className="mb-3">
                                <p className="font-bold text-ink">{tx(plan.label)}</p>
                                <p className="text-3xl font-extrabold mt-1 text-ink">
                                    ₪{plan.price_ils}
                                    <span className="text-sm font-normal text-ink-muted"> / {plan.period_days === 30 || plan.period_days === 31 ? tx("חודש") : tx("{0} ימים", { 0: plan.period_days })}</span>
                                </p>
                            </div>
                            <ul className="space-y-1.5 mb-3 flex-1">
                                {shown.map(m => (
                                    <li key={m.name} className="flex items-start gap-2 text-sm text-ink">
                                        <Check className="h-4 w-4 mt-0.5 shrink-0 text-success" />
                                        <span>{tx(m.name)}{m.limit ? <span className="text-ink-subtle"> · {limitWords(m.limit)}</span> : null}</span>
                                    </li>
                                ))}
                            </ul>
                            {plan.modules.length > COLLAPSED_MODULES && (
                                <button
                                    onClick={() => setExpanded(e => ({ ...e, [plan.key]: !open }))}
                                    className="flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink mb-4 w-fit"
                                >
                                    <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
                                    {open ? tx("הצג פחות") : tx("הצג הכול ({0})", { 0: plan.modules.length })}
                                </button>
                            )}
                            {isCurrent ? (
                                <div className="w-full py-2.5 rounded-control text-sm text-center text-ink-subtle bg-surface-muted">{tx("המנוי הנוכחי")}</div>
                            ) : !plan.purchasable_now ? (
                                <div className="w-full py-2.5 rounded-control text-sm text-center text-ink-subtle bg-surface-muted">{tx("הרכישה טרם הופעלה")}</div>
                            ) : (
                                <button
                                    onClick={() => go("/api/billing/checkout", plan.key, { plan: plan.key })}
                                    disabled={!!redirecting}
                                    className="w-full py-2.5 rounded-control font-semibold text-sm text-white disabled:opacity-50 transition-opacity hover:opacity-90"
                                    style={{ background: "var(--primary)" }}
                                >
                                    {redirecting === plan.key ? tx("מעבר לתשלום...") : status?.has_active_subscription ? tx("שדרג / שנה מנוי") : tx("רכישת המנוי")}
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>}

            <p className="text-center text-xs text-ink-subtle">
                {tx("תשלום חודשי ללא התחייבות — ביטול נכנס לתוקף בסוף החודש ששולם · תשלום שנתי — התחייבות לשנה ·")}{" "}
                <a href={`${BIZFIND_URL}/billing-terms`} target="_blank" rel="noopener" className="underline hover:text-ink-muted">{tx("תקנון ביטולים וחיובים")}</a>
            </p>
        </div>
    );
}
