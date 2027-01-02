"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, Rocket, Zap } from "lucide-react";
import { GLASS_CARD, PRIMARY_BTN } from "@/lib/look";

const API = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

// The same live Super Admin features used by the main marketing website.
type Feature = { key: string; label: string; enabled: boolean; limit: number | null; period?: string | null; field_bound?: boolean };
type ApiPlan = { key: string; label: string; price_ils: number; days: number; is_trial: boolean; scope_bizcontrol: boolean; features: Feature[] };
function summarize(features: Feature[]) {
    const priority = ["crm", "calendar", "pos", "online_booking", "staff_seats", "whatsapp", "invoice_ai_scan", "customer_club", "multi_location"];
    const rank = (key: string) => { const i = priority.indexOf(key); return i < 0 ? priority.length : i; };
    const periods: Record<string, string> = { monthly: "בחודש", daily: "ביום", weekly: "בשבוע", yearly: "בשנה" };
    return features.filter(f => f.enabled).sort((a,b)=>rank(a.key)-rank(b.key)).slice(0,9).map(f =>
        f.label + (f.limit !== null ? `: עד ${f.limit}${periods[f.period || ""] ? " " + periods[f.period || ""] : ""}` : "") + (f.field_bound ? " (לפי תחום העסק)" : ""));
}

function PlanCard({
    tier,
    scope,
    featured,
}: {
    tier: { key: string; label: string; price: number; badge: string | null; features: string[] };
    scope: "bizfind" | "bizcontrol";
    featured?: boolean;
}) {
    return (
        <div className="bfx-card" style={{
            ...GLASS_CARD,
            flex: 1,
            border: featured ? "1.5px solid var(--bf-text)" : "1px solid var(--bf-line)",
            padding: "2rem 1.5rem",
            position: "relative",
            boxShadow: featured ? "0 10px 40px rgb(var(--bf-text-rgb) / .08)" : "none",
            display: "flex",
            flexDirection: "column" as const,
        }}>
            {tier.badge && (
                <div style={{ position: "absolute", top: -13, left: "50%", transform: "translateX(-50%)", background: "var(--bf-accent)", color: "var(--bf-on-accent)", fontWeight: 800, fontSize: "0.75rem", padding: "0.25rem 0.8rem", borderRadius: 20 }}>
                    {tier.badge}
                </div>
            )}
            <div style={{ fontWeight: 800, fontSize: "1.2rem", color: "var(--bf-text)", marginBottom: "0.35rem" }}>{tier.label}</div>
            <div style={{ marginBottom: "1.25rem" }}>
                <span style={{ fontSize: "2.2rem", fontWeight: 900, color: "var(--bf-text)", fontVariantNumeric: "tabular-nums" }}>₪{tier.price}</span>
                <span style={{ fontSize: "0.85rem", color: "var(--bf-faint)", marginRight: "0.3rem" }}>/ חודש · ללא התחייבות</span>
            </div>
            <ul style={{ listStyle: "none", padding: 0, margin: "0 0 1.5rem", flex: 1 }}>
                {tier.features.map(f => (
                    <li key={f} style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem", fontSize: "0.88rem", color: "var(--bf-muted)", marginBottom: "0.55rem" }}>
                        <Check size={15} style={{ color: "var(--bf-text)", flexShrink: 0, marginTop: 2 }} aria-hidden /> {f}
                    </li>
                ))}
            </ul>
            <Link
                href={tier.key === "enterprise" ? "mailto:support@biz-control.com?subject=BizControl%20Enterprise" : "/for-business/register?plan=trial"}
                style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.2rem",
                    background: featured ? "var(--bf-accent)" : "var(--bf-glass)",
                    color: featured ? "var(--bf-on-accent)" : "var(--bf-text)",
                    border: featured ? "none" : "1px solid var(--bf-line)",
                    padding: "0.75rem",
                    borderRadius: 12,
                    fontWeight: 800,
                    fontSize: "0.9rem",
                    textDecoration: "none",
                    transition: "opacity .15s",
                }}
            >
                {tier.key === "enterprise" ? "דברו איתנו" : "התחילו חודש חינם"} <ChevronLeft size={16} aria-hidden />
            </Link>
        </div>
    );
}

export default function PricingPage() {
    const [tiers, setTiers] = useState<{ key: string; label: string; price: number; badge: string | null; features: string[] }[]>([]);
    const [trialDays, setTrialDays] = useState(30);

    useEffect(() => {
        fetch(`${API}/api/marketplace/plans`)
            .then(r => r.json())
            .then((data: ApiPlan[]) => {
                const trial = data.find(p => p.is_trial);
                if (trial) setTrialDays(trial.days);
                setTiers(
                    data
                        .filter(p => !p.is_trial && p.scope_bizcontrol)
                        .map(p => ({
                            key: p.key,
                            label: p.label,
                            price: p.price_ils,
                            badge: p.key !== "enterprise" && trial ? "חודש ראשון חינם" : null,
                            features: summarize(p.features || []),
                        }))
                );
            })
            .catch(() => {});
    }, []);

    return (
        <div dir="rtl" style={{ color: "var(--bf-text)", background: "var(--bf-bg)", minHeight: "100vh" }}>

            {/* Header */}
            <header style={{ background: "rgb(var(--bf-bg-rgb) / .85)", backdropFilter: "blur(14px)", borderBottom: "1px solid var(--bf-line)", padding: "0 1.5rem", height: 64, display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, zIndex: 50 }}>
                <Link href="/" style={{ textDecoration: "none", display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <img src="/logo.png" alt="" style={{ width: 32, height: 32, objectFit: "contain" }} />
                    <span style={{ fontWeight: 800, fontSize: "1.1rem", color: "var(--bf-text)" }}>BizFind</span>
                </Link>
                <Link href="/studio/login" style={{ color: "var(--bf-muted)", fontWeight: 600, fontSize: "0.9rem", textDecoration: "none" }}>כניסה לעסקים</Link>
            </header>

            <div style={{ maxWidth: 1100, margin: "0 auto", padding: "4rem 1.5rem" }}>

                {/* Hero */}
                <div style={{ textAlign: "center", marginBottom: "3.5rem" }}>
                    <h1 className="bfx-rise" style={{ fontSize: "clamp(2.1rem,5.5vw,3.6rem)", fontWeight: 900, letterSpacing: "-0.02em", lineHeight: 1.15, color: "var(--bf-text)", marginBottom: "0.9rem", textWrap: "balance" as never }}>
                        בחרו את התוכנית המתאימה לכם
                    </h1>
                    <p className="bfx-rise" style={{ fontSize: "1.1rem", color: "var(--bf-muted)", maxWidth: 560, margin: "0 auto 1.75rem", ["--delay" as string]: "150ms" }}>
                        עסק קטן ופרו מתחילים ב־{trialDays} ימי ניסיון ללא כרטיס אשראי. חברה גדולה מצטרפת דרך נציג.
                    </p>

                    {/* Trial banner */}
                    <Link className="bfx-rise" href="/for-business/register?plan=trial" style={{
                        ...PRIMARY_BTN, display: "inline-flex", padding: "0.9rem 2rem", fontSize: "1rem", ["--delay" as string]: "300ms",
                    }}>
                        <Rocket size={18} aria-hidden /> התחילו חודש ראשון חינם <ChevronLeft size={18} aria-hidden />
                    </Link>
                    <p className="bfx-rise" style={{ color: "var(--bf-faint)", fontSize: "0.8rem", marginTop: "0.6rem", display: "flex", gap: "0.9rem", justifyContent: "center", flexWrap: "wrap", ["--delay" as string]: "420ms" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}><Check size={13} aria-hidden /> ללא כרטיס אשראי</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}><Check size={13} aria-hidden /> מבטלים מתי שרוצים</span>
                    </p>
                </div>

                {/* ── Plans ── */}
                <div style={{ marginBottom: "4rem" }}>
                    <div data-reveal="" style={{ ...GLASS_CARD, borderRadius: 16, padding: "1.25rem 1.5rem", marginBottom: "1.75rem", maxWidth: 640, marginInline: "auto" }}>
                        <div style={{ fontWeight: 800, fontSize: "1.1rem", color: "var(--bf-text)", marginBottom: "0.3rem", display: "flex", alignItems: "center", gap: "0.35rem" }}><Zap size={18} aria-hidden /> BizFind + BizControl</div>
                        <div style={{ fontSize: "0.88rem", color: "var(--bf-muted)" }}>
                            כל תוכנית כוללת מערכת ניהול בהתאם לפיצ׳רים שבמסלול. הקופה זמינה גם בתקופת הניסיון; סליקת אשראי דרך המערכת דורשת חיבור נפרד ל־PayMe.
                        </div>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1.25rem", maxWidth: 1000, marginInline: "auto" }}>
                        {tiers.map((t, i) => (
                            <div key={t.key} data-reveal="" style={{ display: "flex", ["--d" as string]: `${i * 130}ms` }}>
                                <PlanCard tier={t} scope="bizcontrol" featured={t.badge !== null} />
                            </div>
                        ))}
                    </div>
                    <p style={{ textAlign: "center", color: "var(--bf-faint)", fontSize: "0.82rem", marginTop: "1rem" }}>
                        המחירים לחודש, לפני מע״מ. תשלום חודשי ללא התחייבות; תשלום שנתי — התחייבות לשנה. סליקת אשראי בתשלום נפרד.
                        {" "}<Link href="/billing-terms" style={{ color: "var(--bf-muted)" }}>תקנון ביטולים וחיובים</Link>
                    </p>
                </div>

                {/* FAQ */}
                <div data-reveal="" style={{ ...GLASS_CARD, maxWidth: 640, margin: "0 auto", padding: "2rem" }}>
                    <h2 style={{ fontWeight: 800, fontSize: "1.2rem", marginBottom: "1.5rem", color: "var(--bf-text)" }}>שאלות נפוצות</h2>
                    {[
                        ["מה כולל החודש החינמי?", `${trialDays} ימי ניסיון, כולל קופה. סליקה דרך המערכת דורשת חיבור נפרד לספק.`],
                        ["מה קורה בסוף החודש?", "תקבלו התראה 7 ו-3 ימים לפני הסיום. בוחרים מסלול לפני שהחודש נגמר, אחרת הגישה למערכת נחסמת עד שבוחרים."],
                        ["האם הנתונים משותפים בין BizFind ל-BizControl?", "כן. שתי הפלטפורמות עובדות על אותה מערכת — נרשמים פעם אחת, הנתונים זמינים בכל מקום."],
                        ["אפשר לעבור מסלול?", "כן, בכל שלב."],
                        ["איך מבטלים?", "תשלום חודשי — מבטלים מתי שרוצים, והביטול נכנס לתוקף בסוף החודש ששולם. תשלום שנתי — התחייבות לשנה, מתחדש לבד עד שמבטלים. הפרטים בתקנון הביטולים והחיובים."],
                    ].map(([q, a]) => (
                        <div key={q} style={{ borderBottom: "1px solid var(--bf-line)", paddingBottom: "1rem", marginBottom: "1rem" }}>
                            <div style={{ fontWeight: 700, color: "var(--bf-text)", marginBottom: "0.3rem", fontSize: "0.92rem" }}>{q}</div>
                            <div style={{ color: "var(--bf-muted)", fontSize: "0.88rem", lineHeight: 1.6 }}>{a}</div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
