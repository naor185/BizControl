"use client";
import AfterMount from "@/components/AfterMount";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, API_BASE } from "@/lib/api";
import CityInput from "@/components/CityInput";
import Link from "next/link";
import { Bell, CalendarDays, CreditCard, FlaskConical, PartyPopper, Rocket, Users, Zap } from "lucide-react";
import { isNativeApp } from "@/lib/platform";
import { BIZFIND_URL } from "@/lib/config";

import { tx } from "@/lib/i18n";
// ── Types ─────────────────────────────────────────────────────────────────────

type PlanFeature = { key: string; label: string; enabled: boolean; limit: number | null };
type Plan = {
    key: string; label: string; price_ils: number; days: number;
    scope_bizcontrol: boolean; is_trial: boolean; features: PlanFeature[];
};
type StudioMe = {
    name: string; subscription_plan: string; plan_expires_at?: string;
    city?: string; description?: string; phone?: string;
};

// Business types come from the one list (GET /api/public/business-types). BizControl offers the types
// that take appointments — shops without them are listed on BizFind only.
type BusinessType = { key: string; label: string };

// ── Progress bar ──────────────────────────────────────────────────────────────

function Progress({ step, total }: { step: number; total: number }) {
    return (
        <div className="flex gap-1.5 justify-center mb-8">
            {Array.from({ length: total }, (_, i) => (
                <div key={i} className={`h-1.5 rounded-full transition-all duration-300 ${
                    i < step ? "bg-brand w-8" : "bg-line w-4"
                }`} />
            ))}
        </div>
    );
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function OnboardingPage() {
    return <AfterMount><OnboardingPageInner /></AfterMount>;
}

function OnboardingPageInner() {
    const router = useRouter();
    const [step, setStep] = useState(1);
    const [me, setMe] = useState<StudioMe | null>(null);
    const [plans, setPlans] = useState<Plan[]>([]);
    // inside the app: no plan with a price (Apple: no buying outside the app from it) — the free month only
    const [isNative] = useState(() => isNativeApp());
    const [saving, setSaving] = useState(false);

    // Form state
    const [businessName, setBusinessName] = useState("");
    const [category, setCategory] = useState("");
    const [categoryOther, setCategoryOther] = useState("");
    const [city, setCity] = useState("");
    const [address, setAddress] = useState("");
    const [phone, setPhone] = useState("");
    const [description, setDescription] = useState("");
    const [selectedPlan, setSelectedPlan] = useState<string>("trial");
    const [types, setTypes] = useState<BusinessType[]>([]);

    const TOTAL_STEPS = 3;

    useEffect(() => {
        const load = async () => {
            try {
                const [meData, plansData, typesData] = await Promise.all([
                    // the business's name and plan — /api/me never existed: every new business from BizFind landed on
                    // the sign-in page here instead (found 2026-10-20)
                    Promise.all([apiFetch<{ studio_name?: string | null }>("/api/auth/me"),
                                 apiFetch<{ subscription_plan: string; plan_expires_at?: string | null }>("/api/auth/studio-info")])
                        .then(([u, st]): StudioMe => ({ name: u.studio_name || "", subscription_plan: st.subscription_plan,
                                                        plan_expires_at: st.plan_expires_at || undefined })),
                    fetch(`${API_BASE}/api/marketplace/plans`).then(r => r.json()).catch(() => []),
                    fetch(`${API_BASE}/api/public/business-types?include_directory=false`).then(r => r.json()).catch(() => []),
                ]);
                setTypes(typesData || []);
                setMe(meData);
                setBusinessName(meData.name || "");
                // what the business already gave when it signed up on BizFind — no asking twice: with its type and
                // city known, the page opens on the plans; "חזרה" still shows the details to change (2026-12-01)
                try {
                    const known = await apiFetch<{ business_name?: string | null; category?: string | null; category_other?: string | null;
                        city?: string | null; address?: string | null; phone?: string | null; description?: string | null }>("/api/marketplace/studio/onboarding");
                    if (known.business_name) setBusinessName(known.business_name);
                    if (known.category) setCategory(known.category);
                    if (known.category_other) setCategoryOther(known.category_other);
                    if (known.city) setCity(known.city);
                    if (known.address) setAddress(known.address);
                    if (known.phone) setPhone(known.phone);
                    if (known.description) setDescription(known.description);
                    if (known.category && known.city) setStep(2);
                } catch { /* the details step asks */ }
                setPlans(plansData || []);
                // Pre-select current plan or trial
                setSelectedPlan(meData.subscription_plan || "trial");
            } catch {
                router.replace("/login");
            }
        };
        load();
    }, [router]);

    const saveProfile = async () => {
        setSaving(true);
        try {
            await apiFetch("/api/marketplace/studio/me", {
                method: "PATCH",
                body: JSON.stringify({
                    business_name: businessName.trim() || undefined,
                    category: category || undefined,
                    category_other: category === "other" ? categoryOther.trim() : undefined,
                    city: city.trim() || undefined,
                    address: address.trim() || undefined,
                    phone: phone.trim() || undefined,
                    description: description.trim() || undefined,
                }),
            });
        } catch { /* non-blocking */ }
        finally { setSaving(false); }
    };

    const next = async () => {
        if (step === 1) await saveProfile();
        setStep(s => s + 1);
    };

    const finish = async () => {
        await saveProfile();
        router.replace("/dashboard");         // the guide opens there, with the first steps (components/tour)
    };

    const trialDaysLeft = (() => {
        if (!me?.plan_expires_at) return null;
        const diff = Math.ceil((new Date(me.plan_expires_at).getTime() - Date.now()) / 86_400_000);
        return diff > 0 ? diff : 0;
    })();

    const inputCls = "w-full border border-line rounded-control px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary-200)] bg-white";
    const labelCls = "block text-sm font-semibold text-ink-muted mb-1.5";

    if (!me) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="w-10 h-10 rounded-full border-4 border-line border-t-[var(--primary)] animate-spin" />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
            <div className="w-full max-w-lg">

                {/* Logo */}
                <div className="text-center mb-8">
                    <Link href="/" className="inline-block no-underline">
                        <img src="/logo.png" alt="BizControl" className="h-16 w-auto mx-auto" />
                    </Link>
                    {trialDaysLeft !== null && (
                        <div className="mt-2 inline-flex items-center gap-1.5 bg-warning-soft text-warning text-xs font-bold px-3 py-1 rounded-full">
                            <FlaskConical className="h-3.5 w-3.5" aria-hidden />{trialDaysLeft} {tx("ימי ניסיון נותרו")}
                        </div>
                    )}
                </div>

                <div className="bg-white rounded-dialog shadow-overlay border border-line p-8">
                    <Progress step={step} total={TOTAL_STEPS} />

                    {/* ── Step 1: Business Details ── */}
                    {step === 1 && (
                        <div>
                            <h1 className="text-2xl font-black text-ink mb-1">{tx("ברוכים הבאים!")}</h1>
                            <p className="text-ink-subtle text-sm mb-6">{tx("בואו נגדיר את פרטי העסק שלכם. זה ייקח פחות מדקה.")}</p>

                            <div className="space-y-4">
                                <div>
                                    <label className={labelCls}>{tx("שם העסק *")}</label>
                                    <input className={inputCls} value={businessName} onChange={e => setBusinessName(e.target.value)} placeholder={tx("שם העסק כפי שהלקוחות מכירים אותו")} maxLength={120} />
                                </div>
                                <div>
                                    <label className={labelCls}>{tx("קטגוריה *")}</label>
                                    <select className={inputCls} value={category} onChange={e => setCategory(e.target.value)}>
                                        <option value="">{tx("בחרו קטגוריה")}</option>
                                        {types.map(t => <option key={t.key} value={t.key}>{tx(t.label)}</option>)}
                                    </select>
                                    {category === "other" && (
                                        <input
                                            className={inputCls + " mt-2"}
                                            value={categoryOther}
                                            onChange={e => setCategoryOther(e.target.value)}
                                            placeholder={tx("פרטו את קטגוריית העסק")}
                                            maxLength={60}
                                            autoFocus
                                        />
                                    )}
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className={labelCls}>{tx("עיר *")}</label>
                                        <CityInput className={inputCls} value={city} onChange={setCity} />
                                    </div>
                                    <div>
                                        <label className={labelCls}>{tx("טלפון")}</label>
                                        <input className={inputCls} value={phone} onChange={e => setPhone(e.target.value)} placeholder="050-000000" dir="ltr" />
                                    </div>
                                </div>
                                <div>
                                    <label className={labelCls}>{tx("כתובת")}</label>
                                    <input className={inputCls} value={address} onChange={e => setAddress(e.target.value)} placeholder={tx("רחוב הרצל 5, קומה 2")} />
                                </div>
                                <div>
                                    <label className={labelCls}>{tx("תיאור קצר (יוצג בפרופיל)")}</label>
                                    <textarea
                                        className={`${inputCls} resize-none`} rows={3}
                                        value={description} onChange={e => setDescription(e.target.value)}
                                        placeholder={tx("ספרו ללקוחות מה מיוחד אצלכם...")}
                                        maxLength={400}
                                    />
                                </div>
                            </div>

                            <button
                                onClick={next}
                                disabled={!businessName.trim() || !city.trim() || saving}
                                className="mt-6 w-full bg-brand hover:bg-[var(--primary-600)] transition-colors text-on-brand font-black py-3.5 rounded-card text-base disabled:opacity-40 shadow-lg"
                            >
                                {saving ? tx("שומר...") : tx("המשיכו ←")}
                            </button>
                        </div>
                    )}

                    {/* ── Step 2: Choose Plan ── */}
                    {step === 2 && (
                        <div>
                            <h1 className="text-2xl font-black text-ink mb-1">{tx("המסלולים")}</h1>
                            <p className="text-ink-subtle text-sm mb-6">
                                {trialDaysLeft !== null
                                    ? tx("יש לכם עוד {0} ימים בחודש החינמי, עם כל המערכת פתוחה. בסופו בוחרים מסלול.", { 0: trialDaysLeft })
                                    : tx("בחרו את המסלול המתאים לכם.")}
                            </p>

                            <div className="space-y-2.5 max-h-96 overflow-y-auto pb-1">
                                {(isNative ? plans.filter(p => p.is_trial) : plans).map(plan => {
                                    const sel = selectedPlan === plan.key;
                                    const isBizControl = plan.scope_bizcontrol;
                                    return (
                                        <button
                                            key={plan.key}
                                            onClick={() => setSelectedPlan(plan.key)}
                                            className={`w-full rounded-card p-4 text-start border-2 transition-all ${
                                                sel
                                                    ? "border-brand bg-[var(--primary-50)]"
                                                    : "border-line bg-white hover:border-line"
                                            }`}
                                        >
                                            <div className="flex items-start gap-3">
                                                {plan.is_trial
                                                    ? <Rocket className="w-5 h-5 mt-0.5 text-warning shrink-0" aria-hidden />
                                                    : <Zap className="w-5 h-5 mt-0.5 text-brand shrink-0" aria-hidden />}
                                                <div className="flex-1">
                                                    <div className="flex items-center justify-between">
                                                        <span className="font-bold text-ink text-sm">
                                                            {tx(plan.label)}
                                                            {plan.is_trial && (
                                                                <span className="ms-2 text-xs bg-warning-soft text-warning px-2 py-0.5 rounded-full font-semibold">
                                                                    {plan.days} {tx("ימים חינם")}
                                                                </span>
                                                            )}
                                                        </span>
                                                        <span className="font-black text-sm text-brand">
                                                            {plan.is_trial ? tx("חינם") : tx("₪{0}/חודש", { 0: plan.price_ils })}
                                                        </span>
                                                    </div>
                                                    <div className="text-xs text-ink-subtle mt-0.5">
                                                        {isBizControl ? "BizFind + BizControl" : tx("BizFind בלבד")}
                                                    </div>
                                                    {sel && plan.features.length > 0 && (
                                                        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5">
                                                            {plan.features.filter(f => f.enabled).slice(0, 6).map(f => (
                                                                <div key={f.key} className="text-xs text-ink-muted flex items-center gap-1">
                                                                    <span className="text-brand">✓</span>
                                                                    {tx(f.label)}{f.limit ? tx(" (עד {0})", { 0: f.limit }) : ""}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                                {sel && <span className="text-brand font-bold">✓</span>}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            <p className="text-center text-xs text-ink-subtle mt-3">
                                {tx("תשלום חודשי ללא התחייבות ·")}{" "}
                                <a href={`${BIZFIND_URL}/billing-terms`} target="_blank" rel="noopener" className="underline">{tx("תקנון ביטולים וחיובים")}</a>
                            </p>

                            <div className="flex gap-3 mt-6">
                                <button onClick={() => setStep(1)} className="flex-1 py-3 rounded-card border border-line text-ink-muted font-semibold text-sm hover:bg-surface-muted">
                                    {tx("חזרה")}
                                </button>
                                <button onClick={() => setStep(3)} className="flex-[2] bg-brand hover:bg-[var(--primary-600)] transition-colors text-on-brand font-black py-3 rounded-card text-sm shadow-lg">
                                    {tx("המשיכו ←")}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* ── Step 3: Ready! ── */}
                    {step === 3 && (
                        <div className="text-center">
                            <PartyPopper className="mb-4 mx-auto text-ink-subtle shrink-0 h-14 w-14" aria-hidden />
                            <h1 className="text-2xl font-black text-ink mb-2">{tx("הכל מוכן!")}</h1>
                            <p className="text-ink-subtle text-sm mb-6">
                                <strong className="text-ink">{businessName}</strong> {tx("מוכן לפעולה.")}
                                {trialDaysLeft !== null && tx(" יש לכם {0} ימי ניסיון מלאים.", { 0: trialDaysLeft })}
                            </p>

                            {/* Quick actions */}
                            <div className="grid grid-cols-2 gap-3 mb-6 text-start">
                                {[
                                    { icon: CalendarDays, title: tx("יומן"), desc: tx("נהלו תורים ומפגשים"), href: "/calendar" },
                                    { icon: Users, title: tx("לקוחות"), desc: tx("CRM מלא"), href: "/clients" },
                                    { icon: CreditCard, title: tx("תשלומים"), desc: tx("קבלות ודוחות"), href: "/payments" },
                                    { icon: Bell, title: tx("אוטומציות"), desc: tx("WhatsApp + תזכורות"), href: "/automation" },
                                ].map(item => (
                                    <Link key={item.href} href={item.href} className="bg-surface-muted hover:bg-[var(--primary-50)] border border-line hover:border-[var(--primary-200)] rounded-card p-3.5 no-underline transition-colors block">
                                        <item.icon className="h-6 w-6 mb-1 text-brand-text" aria-hidden />
                                        <div className="font-bold text-ink text-sm">{item.title}</div>
                                        <div className="text-xs text-ink-subtle">{item.desc}</div>
                                    </Link>
                                ))}
                            </div>

                            <button
                                onClick={finish}
                                disabled={saving}
                                className="w-full bg-brand hover:bg-[var(--primary-600)] transition-colors text-on-brand font-black py-4 rounded-card text-base shadow-lg disabled:opacity-40"
                            >
                                {saving ? tx("שומר...") : tx("הגדר את החנות שלי ←")}
                            </button>

                            <p className="text-xs text-ink-subtle mt-3">
                                {tx("ניתן תמיד לעבור ליומן התורים מהתפריט למטה")}
                            </p>

                            <button onClick={() => setStep(2)} className="text-xs text-ink-subtle hover:text-ink-muted mt-2 underline">
                                {tx("← חזרה לבחירת מסלול")}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
