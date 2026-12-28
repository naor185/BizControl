"use client";
import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { API } from "@/lib/api";
import { setStudioToken, goToBizControl } from "@/lib/handoff";
import { PartyPopper, Rocket, Search, Zap } from "lucide-react";
import PasswordInput from "@/components/PasswordInput";
import CityInput from "@/components/CityInput";
import { GLASS_CARD, OPTION_STYLE } from "@/lib/look";

// ── The plans ─────────────────────────────────────────────────────────────────
// Every new business starts with the free month, everything open (owner, 2026-10-10); a plan is chosen when it
// ends. The sign-up only says the month is free — the plans and their prices are shown after it, in BizControl's
// first steps (owner, 2026-12-01: "first he signs up, then he sees the prices"). The month's name and length come
// from the plans the superadmin set (GET /api/marketplace/plans).
// Two steps: the business — everything about it at once (type, city from a list, address, description), so
// BizControl's first steps don't ask again — then the account.
type ApiPlan = { key: string; label: string; price_ils: number; days: number; is_trial: boolean };

// The business types come from the one list (GET /api/public/business-types) — BizFind lists every
// type, including shops without appointments.
type BusinessType = { key: string; label: string };

// ── Step indicator ────────────────────────────────────────────────────────────

function Steps({ current, total }: { current: number; total: number }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", justifyContent: "center", marginBottom: "2rem" }}>
            {Array.from({ length: total }, (_, i) => (
                <div key={i} style={{
                    width: i < current ? 28 : 10,
                    height: 6,
                    borderRadius: 6,
                    background: i < current ? "var(--bf-accent)" : "rgb(var(--bf-text-rgb) / .15)",
                    transition: "all .3s",
                }} />
            ))}
        </div>
    );
}

// ── Main component ────────────────────────────────────────────────────────────

function RegisterInner() {
    const listingOnly = useSearchParams().get("plan") === "listing_free";
    const [listingAvailable, setListingAvailable] = useState(false);
    const [plans, setPlans] = useState<ApiPlan[]>([]);

    const [step, setStep] = useState(1);
    const [form, setForm] = useState({
        business_name: "",
        category: "",
        category_other: "",
        tax_business_type: "",
        city: "",
        address: "",
        description: "",
        owner_name: "",
        email: "",
        password: "",
        password_confirm: "",
        phone: "",
    });
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);
    const [types, setTypes] = useState<BusinessType[]>([]);
    useEffect(() => {
        fetch(`${API}/api/public/business-types`).then(r => r.json()).then(setTypes).catch(() => setTypes([]));
        fetch(`${API}/api/marketplace/plans`).then(r => r.json()).then(setPlans).catch(() => setPlans([]));
        fetch(`${API}/api/marketplace/listing/availability`).then(r => r.json()).then(data => setListingAvailable(data.available === true)).catch(() => setListingAvailable(false));
    }, []);

    const freeMonth = plans.find(p => p.is_trial);
    const freeLabel = listingOnly ? "כרטיס עסקי חינמי" : (freeMonth?.label || "חודש ראשון חינם");
    const freeDays = freeMonth?.days || 30;
    const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

    const next = () => { setErr(null); setStep(s => s + 1); };
    const back = () => { setErr(null); setStep(s => s - 1); };

    const canStep2 = form.business_name.trim().length >= 2 && form.category
        && (form.category !== "other" || form.category_other.trim().length >= 2)
        && form.city.trim() && (listingOnly || form.tax_business_type);
    const passwordsMatch = form.password === form.password_confirm;
    const phoneDigits = form.phone.replace(/\D/g, "");
    const canStep3 = form.owner_name.trim().length >= 2 && form.email.trim()
        && form.password.length >= 6 && passwordsMatch
        && phoneDigits.length >= 9 && (!listingOnly || listingAvailable);

    const submit = async () => {
        setLoading(true);
        setErr(null);
        try {
            const res = await fetch(`${API}/api/marketplace/auth/register`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    business_name: form.business_name.trim(),
                    category: form.category,
                    tax_business_type: listingOnly ? undefined : form.tax_business_type,
                    category_other: form.category === "other" ? form.category_other.trim() : undefined,
                    city: form.city.trim(),
                    address: form.address.trim() || undefined,
                    description: form.description.trim() || undefined,
                    owner_name: form.owner_name.trim(),
                    email: form.email.trim(),
                    password: form.password,
                    phone: form.phone.trim() || undefined,
                    plan_key: listingOnly ? "listing_free" : "trial",
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "שגיאה ברישום");
            setStudioToken(data.access_token);
            setSuccess(true);
        } catch (e: any) {
            setErr(e.message);
        } finally {
            setLoading(false);
        }
    };

    const inputStyle = {
        width: "100%", border: "1px solid rgb(var(--bf-text-rgb) / .16)", borderRadius: 12,
        padding: "0.75rem 1rem", fontSize: "1rem", outline: "none",
        color: "var(--bf-text)", background: "rgb(var(--bf-text-rgb) / .07)",
        boxSizing: "border-box" as const, colorScheme: "var(--bf-scheme)" as const,
    };
    const labelStyle = { display: "block", fontSize: "0.85rem", fontWeight: 700, color: "var(--bf-muted)", marginBottom: "0.45rem" };

    if (success) {
        return (
            <div style={{ textAlign: "center", padding: "2rem 0.5rem" }}>
                <PartyPopper size={48} strokeWidth={1.5} aria-hidden style={{ marginBottom: "0.75rem" }} />
                <h2 style={{ fontWeight: 900, color: "var(--bf-text)", marginBottom: "0.4rem", fontSize: "1.4rem" }}>ברוכים הבאים!</h2>
                <p style={{ color: "var(--bf-muted)", fontSize: "0.9rem", marginBottom: "1.75rem" }}>
                    העסק שלכם נרשם בהצלחה.
                </p>

                {listingOnly ? (
                    <div style={{ ...GLASS_CARD, padding: "1.25rem", marginBottom: "1.25rem" }}>
                        <h3 style={{fontWeight:800}}>הכרטיס העסקי שלך מוכן לעריכה</h3>
                        <p style={{color:"var(--bf-muted)", lineHeight:1.6}}>נשלח אליך מייל לאימות. אחרי האימות אפשר לפרסם את הכרטיס, להוסיף תמונות ושעות פעילות. ניתן להוסיף יומן באותו החשבון בהמשך.</p>
                        <Link href="/studio/dashboard" style={{display:"inline-block",marginTop:16,background:"var(--bf-accent)",color:"var(--bf-on-accent)",padding:"12px 20px",borderRadius:12,fontWeight:800}}>לכרטיס העסקי שלי ←</Link>
                    </div>
                ) : <><div style={{ ...GLASS_CARD, borderRadius: 16, padding: "1.25rem", marginBottom: "1.25rem", textAlign: "right" }}>
                    <div style={{ fontWeight: 800, color: "var(--bf-text)", marginBottom: "0.35rem", display: "flex", alignItems: "center", gap: "0.35rem" }}><Zap size={16} aria-hidden /> הצעד הבא — הגדרת BizControl</div>
                    <div style={{ fontSize: "0.85rem", color: "var(--bf-muted)", lineHeight: 1.6 }}>
                        כדי לפתוח את היומן, CRM, תשלומים ואוטומציות — כנסו ל-BizControl והשלימו את הגדרות העסק.
                    </div>
                </div>
                <button type="button" onClick={() => goToBizControl("/onboarding")} style={{
                    display: "block", width: "100%", background: "var(--bf-accent)",
                    color: "var(--bf-on-accent)", border: "none", textDecoration: "none", padding: "0.9rem",
                    borderRadius: 14, fontWeight: 800, fontSize: "1rem", cursor: "pointer",
                }}>
                    פתח BizControl ← הגדר את העסק שלי
                </button></>}
            </div>
        );
    }

    return (
        <>
            <Steps current={step} total={2} />
            {listingOnly && !listingAvailable && <p role="status" style={{color:"var(--bf-muted)",textAlign:"center",marginBottom:12}}>בודק זמינות של מסלול הכרטיס העסקי החינמי…</p>}

            {/* Step 1 — the business, all of it; the free month on top */}
            {step === 1 && (
                <div>
                    <div style={{ ...GLASS_CARD, borderRadius: 14, border: "1.5px solid var(--bf-text)", padding: "0.9rem 1.1rem", display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1.5rem" }}>
                        <Rocket size={22} aria-hidden />
                        <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 800, color: "var(--bf-text)" }}>{freeLabel}</div>
                            <div style={{ fontSize: "0.8rem", color: "var(--bf-muted)" }}>{listingOnly ? "כרטיס עסקי ללא הגבלת זמן וללא כרטיס אשראי" : `כל המערכת פתוחה ל-${freeDays} יום, בלי כרטיס אשראי`}</div>
                        </div>
                        <div style={{ fontWeight: 900, color: "var(--bf-text)", fontSize: "1.1rem" }}>חינם</div>
                    </div>

                    <h2 style={{ fontWeight: 900, fontSize: "1.4rem", color: "var(--bf-text)", marginBottom: "0.4rem" }}>פרטי העסק</h2>
                    <p style={{ color: "var(--bf-muted)", fontSize: "0.88rem", marginBottom: "0.75rem" }}>
                        {listingOnly ? "ממלאים פעם אחת — הפרטים נשמרים בכרטיס העסקי, ואפשר להוסיף יומן בהמשך בלי להירשם מחדש." : "ממלאים פעם אחת — הפרטים נכנסים למערכת BizControl וגם לפרופיל של העסק ב-BizFind"}
                    </p>
                    {/* people signing up to BizControl don't know what BizFind is (the owner, 2026-12-03) */}
                    <div style={{ background: "rgb(var(--bf-text-rgb) / .05)", border: "1px solid rgb(var(--bf-text-rgb) / .1)", borderRadius: 12, padding: "0.75rem 0.9rem", marginBottom: "1.5rem", display: "flex", gap: "0.6rem", alignItems: "flex-start" }}>
                        <Search size={18} aria-hidden style={{ flexShrink: 0, marginTop: 2, color: "var(--bf-text)" }} />
                        <div style={{ fontSize: "0.82rem", color: "var(--bf-text)", lineHeight: 1.55 }}>
                            <strong>מה זה BizFind?</strong> אתר חיפוש העסקים של BizControl. לקוחות מחפשים בו עסק לפי תחום ועיר, ומגיעים לפרופיל של העסק שלכם.
                        </div>
                    </div>

                    <div style={{ display: "grid", gap: "1rem" }}>
                        <div>
                            <label style={labelStyle}>שם העסק *</label>
                            <input style={inputStyle} placeholder="שם העסק כפי שהלקוחות מכירים אותו" value={form.business_name} onChange={e => set("business_name", e.target.value)} maxLength={120} />
                        </div>
                        <div>
                            <label style={labelStyle}>קטגוריה *</label>
                            <select style={inputStyle} value={form.category} onChange={e => set("category", e.target.value)}>
                                <option value="" style={OPTION_STYLE}>בחרו קטגוריה</option>
                                {types.map(t => <option key={t.key} value={t.key} style={OPTION_STYLE}>{t.label}</option>)}
                            </select>
                            {form.category === "other" && (
                                <input
                                    style={{ ...inputStyle, marginTop: "0.5rem" }}
                                    placeholder="פרטו את קטגוריית העסק"
                                    value={form.category_other}
                                    onChange={e => set("category_other", e.target.value)}
                                    maxLength={60}
                                    autoFocus
                                />
                            )}
                        </div>
                        {!listingOnly && <div>
                            <label htmlFor="tax-business-type" style={labelStyle}>סיווג העסק לצורך מע"מ *</label>
                            <select id="tax-business-type" required style={inputStyle} value={form.tax_business_type} onChange={e => set("tax_business_type", e.target.value)}>
                                <option value="" style={OPTION_STYLE}>בחרו את סוג העוסק</option>
                                <option value="osek_patur" style={OPTION_STYLE}>עוסק פטור</option>
                                <option value="osek_murshe" style={OPTION_STYLE}>עוסק מורשה</option>
                                <option value="chevra_baam" style={OPTION_STYLE}>חברה בע"מ</option>
                            </select>
                            <p style={{ color: "var(--bf-muted)", fontSize: "0.78rem", marginTop: "0.35rem" }}>לפי רישום העסק במע"מ. פרטי החשבוניות יושלמו בהמשך.</p>
                        </div>}
                        <div>
                            <label style={labelStyle}>עיר *</label>
                            <CityInput style={inputStyle} value={form.city} onChange={v => set("city", v)} />
                        </div>
                        <div>
                            <label style={labelStyle}>כתובת</label>
                            <input style={inputStyle} placeholder="רחוב הגפן 12" value={form.address} onChange={e => set("address", e.target.value)} maxLength={200} />
                        </div>
                        <div>
                            <label style={labelStyle}>תיאור קצר (מוצג בפרופיל)</label>
                            <textarea style={{ ...inputStyle, minHeight: 84, resize: "vertical", fontFamily: "inherit" }} placeholder="ספרו ללקוחות מה מיוחד אצלכם…" value={form.description} onChange={e => set("description", e.target.value)} maxLength={600} />
                        </div>
                    </div>

                    <button onClick={next} disabled={!canStep2} style={{
                        width: "100%", marginTop: "1.75rem", background: "var(--bf-accent)",
                        color: "var(--bf-on-accent)", border: "none", borderRadius: 14, padding: "0.9rem",
                        fontWeight: 800, fontSize: "1rem", cursor: "pointer", opacity: canStep2 ? 1 : 0.45,
                    }}>
                        המשיכו ←
                    </button>
                </div>
            )}

            {/* Step 2 — Account */}
            {step === 2 && (
                <div>
                    <h2 style={{ fontWeight: 900, fontSize: "1.4rem", color: "var(--bf-text)", marginBottom: "0.4rem" }}>יצירת חשבון</h2>
                    <p style={{ color: "var(--bf-muted)", fontSize: "0.88rem", marginBottom: "1.75rem" }}>
                        פרטים אלה ישמשו להתחברות ל-BizFind ול-BizControl
                    </p>

                    {/* Plan summary */}
                    <div style={{ background: "var(--bf-glass-strong)", border: "1px solid var(--bf-line)", borderRadius: 12, padding: "0.75rem 1rem", marginBottom: "1.25rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: "0.85rem", color: "var(--bf-text)", fontWeight: 700, display: "flex", alignItems: "center", gap: "0.3rem" }}><Rocket size={15} aria-hidden /> {freeLabel}</span>
                        <span style={{ fontSize: "0.85rem", color: "var(--bf-text)", fontWeight: 800 }}>חינם</span>
                    </div>

                    <div style={{ display: "grid", gap: "1rem" }}>
                        <div>
                            <label style={labelStyle}>שם מלא *</label>
                            <input style={inputStyle} placeholder="ישראל ישראלי" value={form.owner_name} onChange={e => set("owner_name", e.target.value)} />
                        </div>
                        <div>
                            <label style={labelStyle}>אימייל *</label>
                            <input style={inputStyle} type="email" placeholder="email@example.com" dir="ltr" value={form.email} onChange={e => set("email", e.target.value)} />
                        </div>
                        <div>
                            <label style={labelStyle}>סיסמה * (לפחות 6 תווים)</label>
                            <PasswordInput style={inputStyle} placeholder="••••••••" dir="ltr" autoComplete="new-password" value={form.password} onChange={e => set("password", e.target.value)} />
                        </div>
                        <div>
                            <label style={labelStyle}>אימות סיסמה *</label>
                            <PasswordInput style={inputStyle} placeholder="הקלידו שוב את הסיסמה" dir="ltr" autoComplete="new-password" value={form.password_confirm} onChange={e => set("password_confirm", e.target.value)} />
                            {form.password_confirm.length > 0 && !passwordsMatch && (
                                <p style={{ color: "var(--bf-danger)", fontSize: "0.78rem", marginTop: "0.35rem" }}>הסיסמאות אינן תואמות</p>
                            )}
                        </div>
                        <div>
                            <label style={labelStyle}>טלפון *</label>
                            <input style={inputStyle} type="tel" placeholder="050-0000000" dir="ltr" value={form.phone} onChange={e => set("phone", e.target.value)} />
                            <p style={{ color: "var(--bf-faint)", fontSize: "0.78rem", marginTop: "0.35rem" }}>{listingOnly ? "הטלפון יוצג בכרטיס העסקי לאחר שתבחרו לפרסם אותו." : "הטלפון ישמש את העסק במערכת."}</p>
                        </div>
                    </div>

                    {err && (
                        <div style={{ background: "rgba(248,113,113,.08)", border: "1px solid rgba(248,113,113,.35)", color: "var(--bf-danger)", borderRadius: 12, padding: "0.75rem 1rem", marginTop: "1rem", fontSize: "0.88rem" }}>
                            {err}
                        </div>
                    )}

                    <div style={{ display: "flex", gap: "0.75rem", marginTop: "1.75rem" }}>
                        <button onClick={back} style={{ flex: 1, background: "var(--bf-glass)", color: "var(--bf-text)", border: "1px solid var(--bf-line)", borderRadius: 14, padding: "0.85rem", fontWeight: 700, cursor: "pointer" }}>
                            חזרה
                        </button>
                        <button onClick={submit} disabled={!canStep3 || loading} style={{
                            flex: 2, background: "var(--bf-accent)",
                            color: "var(--bf-on-accent)", border: "none", borderRadius: 14, padding: "0.85rem",
                            fontWeight: 800, fontSize: "1rem", cursor: "pointer", opacity: (canStep3 && !loading) ? 1 : 0.45,
                        }}>
                            {loading ? "יוצר חשבון..." : "הצטרפו עכשיו ←"}
                        </button>
                    </div>

                    <p style={{ textAlign: "center", fontSize: "0.78rem", color: "var(--bf-faint)", marginTop: "1rem" }}>
                        בלחיצה על הצטרפו אתם מסכימים ל<a href="/terms" style={{ color: "var(--bf-text)" }}>תנאי השימוש</a> ול<a href="/billing-terms" style={{ color: "var(--bf-text)" }}>תקנון הביטולים והחיובים</a>
                    </p>
                </div>
            )}
        </>
    );
}

export default function RegisterPage() {
    return (
        <div dir="rtl" style={{ minHeight: "100vh", background: "radial-gradient(ellipse at 50% 0%, var(--bf-glass-strong) 0%, var(--bf-bg) 65%)", color: "var(--bf-text)", display: "flex", alignItems: "center", justifyContent: "center", padding: "2rem 1rem" }}>
            <div style={{ width: "100%", maxWidth: 480 }}>

                {/* Logo */}
                <div className="bfx-rise" style={{ textAlign: "center", marginBottom: "2rem" }}>
                    <Link href="/" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "0.6rem" }}>
                        <img src="/logo.png" alt="" style={{ width: 40, height: 40, objectFit: "contain" }} />
                        <span style={{ fontWeight: 900, fontSize: "1.2rem", color: "var(--bf-text)" }}>BizFind</span>
                    </Link>
                    <p style={{ color: "var(--bf-muted)", fontSize: "0.85rem", marginTop: "0.4rem" }}>הצטרפו לפלטפורמה</p>
                </div>

                <div className="bfx-rise" style={{ background: "var(--bf-surface)", backdropFilter: "blur(14px)", borderRadius: 24, padding: "2rem", border: "1px solid var(--bf-line)", boxShadow: "0 30px 80px rgb(var(--bf-text-rgb) / .07)", ["--delay" as string]: "140ms" }}>
                    <Suspense fallback={<div>טוען...</div>}>
                        <RegisterInner />
                    </Suspense>
                </div>

                <p style={{ textAlign: "center", fontSize: "0.85rem", color: "var(--bf-muted)", marginTop: "1.25rem" }}>
                    יש לכם כבר חשבון?{" "}
                    <Link href="/studio/login" style={{ color: "var(--bf-text)", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3 }}>כניסה</Link>
                </p>
            </div>
        </div>
    );
}
