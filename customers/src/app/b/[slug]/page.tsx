"use client";
import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { API, apiFetch, getToken, imgUrl } from "@/lib/api";
import { getCustomer } from "@/lib/auth";
import AuthModal from "@/components/AuthModal";
import { setStudioToken, goToBizControl } from "@/lib/handoff";
import BusinessTypeIcon from "@/components/BusinessTypeIcon";
import { areaPath } from "@/lib/seo";
import { GLASS_BTN, GLASS_CARD, OPTION_STYLE, PRIMARY_BTN } from "@/lib/look";
import { type VisitCoupon, couponNote, openCouponLink } from "@/lib/coupon";
import { ArrowRight, Ban, BookOpen, CalendarDays, Camera, Check, ClipboardList, Clock, Images, MapPin, MessageCircle,
         Flag, Navigation, PartyPopper, PenLine, Phone, Send, Share2, Star, Ticket, Users, type LucideIcon } from "lucide-react";

// ── Types ────────────────────────────────────────────────────────────────────

interface Profile {
    slug: string; name: string; business_type?: string; business_type_label: string; business_type_icon: string;
    logo_url?: string; cover_url?: string; primary_color: string;
    description?: string; city?: string; address?: string; map_link?: string;
    phone?: string; whatsapp?: string; instagram?: string; hours?: string;
    portfolio_link?: string; review_link_google?: string;
    self_booking_enabled: boolean;
    listing_only?: boolean;
    has_classes?: boolean;          // clients book the business's group classes here (with their membership)
    services: { id: string; name: string; duration_minutes: number; duration_varies?: boolean; price_ils: number; color: string; description?: string; is_bookable_online: boolean }[];
    artists: { id: string; name: string }[];
    reviews: { id: string; client_name: string; rating: number; comment?: string; created_at: string; mine?: boolean }[];
    viewer?: { terms_accepted: boolean; barred: boolean } | null;     // the signed-in customer, for the review form
    avg_rating?: number; review_count: number;
    gallery: string[];
    is_claimed?: boolean;
    business_id?: string;
    google_reviews?: { author?: string; rating?: number; text?: string; relative_time?: string }[];
}

type Day = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
interface DayHours { open: string; close: string; closed: boolean; }
type Hours = Record<Day, DayHours>;

const DAYS: Day[] = ["sun","mon","tue","wed","thu","fri","sat"];
const DAY_LABELS: Record<Day, string> = { sun:"ראשון", mon:"שני", tue:"שלישי", wed:"רביעי", thu:"חמישי", fri:"שישי", sat:"שבת" };

function dur(m: number) {
    if (m <= 0) return "";
    return m < 60 ? `${m} דק׳` : m % 60 === 0 ? `${m / 60} שע׳` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} שע׳`;
}

function isOpenNow(hours: Hours): { open: boolean; label: string } {
    const now = new Date();
    const dayIndex = now.getDay();
    const dayKey = DAYS[dayIndex];
    const day = hours[dayKey];
    if (!day || day.closed) return { open: false, label: "סגור כעת" };
    const [oh, om] = day.open.split(":").map(Number);
    const [ch, cm] = day.close.split(":").map(Number);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const openMin = oh * 60 + om;
    const closeMin = ch * 60 + cm;
    if (nowMin >= openMin && nowMin < closeMin) return { open: true, label: `פתוח · סוגר ${day.close}` };
    if (nowMin < openMin) return { open: false, label: `נפתח ב-${day.open}` };
    return { open: false, label: "סגור כעת" };
}

// ── Claim banner (unclaimed BizFind imports only) ───────────────────────────

type ClaimStep = "closed" | "otp_sent" | "otp_verified" | "done";

const claimInputStyle: React.CSSProperties = {
    width: "100%", border: "1px solid rgb(var(--bf-text-rgb) / .16)", borderRadius: 10,
    padding: "0.6rem 0.85rem", fontSize: "0.9rem", outline: "none",
    color: "var(--bf-text)", background: "rgb(var(--bf-text-rgb) / .07)", boxSizing: "border-box", colorScheme: "var(--bf-scheme)",
};

function ClaimBanner({ businessId, phone }: { businessId: string; phone?: string }) {
    const [step, setStep] = useState<ClaimStep>("closed");
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [otpCode, setOtpCode] = useState("");
    const [claimToken, setClaimToken] = useState("");
    const [ownerName, setOwnerName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");

    const startClaim = async () => {
        setLoading(true); setErr(null);
        try {
            const res = await fetch(`${API}/api/businesses/${businessId}/claim/request-otp`, { method: "POST" });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "שגיאה בשליחת קוד");
            setStep("otp_sent");
        } catch (e: unknown) { setErr(e instanceof Error ? e.message : "שגיאה בשליחת קוד"); }
        finally { setLoading(false); }
    };

    const verifyOtp = async () => {
        setLoading(true); setErr(null);
        try {
            const res = await fetch(`${API}/api/businesses/${businessId}/claim/verify-otp`, {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code: otpCode.trim() }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "קוד שגוי");
            setClaimToken(data.claim_token);
            setStep("otp_verified");
        } catch (e: unknown) { setErr(e instanceof Error ? e.message : "קוד שגוי"); }
        finally { setLoading(false); }
    };

    const completeClaim = async () => {
        setLoading(true); setErr(null);
        try {
            const res = await fetch(`${API}/api/businesses/${businessId}/claim/complete`, {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ claim_token: claimToken, owner_name: ownerName.trim(), email: email.trim(), password }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "שגיאה ביצירת החשבון");
            setStudioToken(data.access_token);
            setStep("done");
        } catch (e: unknown) { setErr(e instanceof Error ? e.message : "שגיאה ביצירת החשבון"); }
        finally { setLoading(false); }
    };

    if (step === "closed") {
        return (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap", background: "var(--bf-glass)", border: "1px solid var(--bf-line)", borderRadius: 12, padding: "0.65rem 1rem", marginBottom: "1.25rem" }}>
                <span style={{ fontSize: "0.82rem", color: "var(--bf-text)", fontWeight: 600 }}>זה העסק שלך? צור קשר לקבל גישה לניהול ושיווק העסק שלך</span>
                <button type="button" onClick={startClaim} disabled={loading || !phone}
                    style={{ background: "var(--bf-accent)", color: "var(--bf-on-accent)", border: "none", borderRadius: 9, padding: "0.4rem 0.9rem", fontWeight: 700, fontSize: "0.78rem", cursor: phone ? "pointer" : "not-allowed", opacity: loading ? 0.7 : 1, whiteSpace: "nowrap" }}>
                    {loading ? "..." : "צור קשר →"}
                </button>
            </div>
        );
    }

    return (
        <div style={{ background: "var(--bf-surface)", border: "1px solid var(--bf-line)", color: "var(--bf-text)", borderRadius: 14, padding: "1.1rem", marginBottom: "1.25rem" }}>
            {step === "otp_sent" && (
                <>
                    <div style={{ fontWeight: 800, fontSize: "0.95rem", marginBottom: "0.3rem" }}>הזן את הקוד שקיבלת</div>
                    <p style={{ color: "var(--bf-muted)", fontSize: "0.8rem", marginBottom: "0.75rem" }}>שלחנו קוד אימות ל-{phone}.</p>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                        <input value={otpCode} onChange={e => setOtpCode(e.target.value)} maxLength={6} dir="ltr" style={{ ...claimInputStyle, textAlign: "center", letterSpacing: "0.25em" }} />
                        <button type="button" onClick={verifyOtp} disabled={loading || otpCode.trim().length < 4}
                            style={{ background: "var(--bf-accent)", color: "var(--bf-on-accent)", border: "none", borderRadius: 10, padding: "0 1.1rem", fontWeight: 700, fontSize: "0.85rem", cursor: "pointer", opacity: loading ? 0.7 : 1, whiteSpace: "nowrap" }}>
                            {loading ? "מאמת..." : "אמת"}
                        </button>
                    </div>
                </>
            )}
            {step === "otp_verified" && (
                <>
                    <div style={{ fontWeight: 800, fontSize: "0.95rem", marginBottom: "0.75rem" }}>כמעט סיימנו — פרטי הכניסה שלך</div>
                    <div style={{ display: "grid", gap: "0.5rem", marginBottom: "0.75rem" }}>
                        <input placeholder="שם מלא" value={ownerName} onChange={e => setOwnerName(e.target.value)} style={claimInputStyle} />
                        <input type="email" placeholder="אימייל" value={email} onChange={e => setEmail(e.target.value)} dir="ltr" style={claimInputStyle} />
                        <input type="password" placeholder="סיסמה" value={password} onChange={e => setPassword(e.target.value)} dir="ltr" style={claimInputStyle} />
                    </div>
                    <button type="button" onClick={completeClaim}
                        disabled={loading || ownerName.trim().length < 2 || !email.trim() || password.length < 6}
                        style={{ width: "100%", background: "var(--bf-accent)", color: "var(--bf-on-accent)", border: "none", borderRadius: 10, padding: "0.65rem", fontWeight: 700, fontSize: "0.88rem", cursor: "pointer", opacity: loading ? 0.7 : 1 }}>
                        {loading ? "יוצר חשבון..." : "סיים והתחל לנהל"}
                    </button>
                </>
            )}
            {step === "done" && (
                <div style={{ textAlign: "center" }}>
                    <PartyPopper size={34} strokeWidth={1.5} aria-hidden style={{ marginBottom: "0.3rem" }} />
                    <div style={{ fontWeight: 800, marginBottom: "0.75rem" }}>העסק שלך אומת!</div>
                    <button type="button" onClick={() => goToBizControl("/onboarding")}
                        style={{ width: "100%", background: "var(--bf-accent)", color: "var(--bf-on-accent)", border: "none", borderRadius: 10, padding: "0.65rem", fontWeight: 700, fontSize: "0.88rem", cursor: "pointer" }}>
                        נהל את העסק שלך עכשיו →
                    </button>
                </div>
            )}
            {err && <div style={{ color: "var(--bf-danger)", fontSize: "0.78rem", marginTop: "0.6rem", fontWeight: 600 }}>{err}</div>}
        </div>
    );
}

// ── Main ─────────────────────────────────────────────────────────────────────

export default function BusinessPage() {
    const { slug } = useParams() as { slug: string };
    const [p, setP] = useState<Profile | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [lightbox, setLightbox] = useState<{ url: string; index: number } | null>(null);
    const [showReview, setShowReview] = useState(false);
    const [reviewForm, setReviewForm] = useState({ client_name: "", rating: 5, comment: "" });
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [reviewError, setReviewError] = useState("");
    const [acceptRules, setAcceptRules] = useState(false);            // the review rules — asked the first time
    // sign in first — to write a review, or to report / block one (then it goes on by itself)
    const [authFor, setAuthFor] = useState<"review" | { id: string; kind: "report" | "block" } | null>(null);
    const [acting, setActing] = useState<{ id: string; kind: "report" | "block" } | null>(null);
    const [actingBusy, setActingBusy] = useState(false);
    const [reviewNote, setReviewNote] = useState("");                 // after a report or a block
    const [activeTab, setActiveTab] = useState<"about" | "services" | "gallery" | "reviews">("about");
    const [showRequestModal, setShowRequestModal] = useState(false);
    const [coupon, setCoupon] = useState<VisitCoupon | null>(null);      // came with the business's coupon link (?c=)

    // signed in, the reviews this customer reported or whose writer they blocked stay out (the server leaves them out)
    const loadProfile = () => {
        const token = getToken();
        return fetch(`${API}/api/marketplace/${slug}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
            .then(r => r.ok ? r.json() : Promise.reject(r.status))
            .then(setP);
    };

    useEffect(() => {
        loadProfile()
            .catch(status => setErr(status === 410 ? "העסק אינו זמין להזמנות כרגע — האתר שלו בארכיון. הוא יחזור לפעול ברגע שהעסק יחדש את המנוי." : "העסק לא נמצא"));
        // Track page view (fire-and-forget)
        fetch(`${API}/api/marketplace/${slug}/view`, { method: "POST" }).catch(() => {});
        const code = new URLSearchParams(window.location.search).get("c");
        if (code) openCouponLink(slug, code).then(setCoupon);
    }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

    // what went wrong, in words — a failed review, report or block must not look done
    const failText = (e: unknown, fallback: string) =>
        !(e instanceof Error) || e instanceof TypeError ? "אין חיבור — נסו שוב."
            : e.message === "HTTP 429" ? "יותר מדי ניסיונות — נסו שוב בעוד כמה דקות."
            : e.message.startsWith("HTTP ") ? fallback : e.message;

    const needsRules = !p?.viewer?.terms_accepted;

    const openReviewForm = () => {
        if (!getToken()) { setAuthFor("review"); return; }                // reviews are written signed in
        setReviewForm(f => f.client_name ? f : { ...f, client_name: getCustomer()?.full_name || "" });
        setShowReview(v => !v);
    };

    const submitReview = async () => {
        setSubmitting(true);
        setReviewError("");
        try {
            await apiFetch(`/api/marketplace/${slug}/reviews`, {
                method: "POST", body: JSON.stringify({ ...reviewForm, accept_rules: acceptRules }),
            });
            setSubmitted(true); setShowReview(false);
            loadProfile().catch(() => {});                                  // the rules are agreed to now
        } catch (e) {
            setReviewError(failText(e, "הביקורת לא נשלחה. נסו שוב."));
        } finally { setSubmitting(false); }
    };

    const startActing = (id: string, kind: "report" | "block") => {
        if (!getToken()) { setAuthFor({ id, kind }); return; }            // reporting and blocking need a sign-in
        setActing({ id, kind });
    };

    // report a review, or block its writer — it disappears for this customer at once (Apple: content people write)
    const actOnReview = async (id: string, kind: "report" | "block", reason?: string) => {
        setActingBusy(true);
        try {
            await apiFetch(`/api/marketplace/reviews/${id}/${kind}`, {
                method: "POST", ...(kind === "report" ? { body: JSON.stringify({ reason }) } : {}),
            });
            setActing(null);
            setReviewNote(kind === "report"
                ? "תודה, הדיווח התקבל. הביקורת הוסתרה אצלך, ונבדוק אותה תוך 24 שעות."
                : "החסימה בוצעה — לא תראו יותר ביקורות של הכותב/ת.");
            await loadProfile();
        } catch (e) {
            alert(failText(e, kind === "report" ? "הדיווח לא נשלח. נסו שוב." : "החסימה לא בוצעה. נסו שוב."));
        } finally { setActingBusy(false); }
    };

    const navLightbox = (dir: 1 | -1) => {
        if (!lightbox || !p) return;
        const next = lightbox.index + dir;
        if (next >= 0 && next < p.gallery.length)
            setLightbox({ url: imgUrl(p.gallery[next]), index: next });
    };

    if (!p && !err) return (
        <div style={{ height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bf-bg)" }}>
            <div style={{ width: 44, height: 44, border: "3px solid rgb(var(--bf-text-rgb) / .18)", borderTopColor: "var(--bf-text)", borderRadius: "50%", animation: "spin .8s linear infinite" }} />
        </div>
    );
    if (err) return (
        <div style={{ height: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "1rem", padding: "0 1.5rem", textAlign: "center", background: "var(--bf-bg)", color: "var(--bf-text)" }}>
            <div style={{ fontWeight: 700, maxWidth: 420, lineHeight: 1.6 }}>{err}</div>
            <Link href="/" style={{ ...GLASS_BTN, fontSize: "0.88rem" }}><ArrowRight size={15} aria-hidden /> חזרה לחיפוש</Link>
        </div>
    );

    let hours: Hours | null = null;
    if (p!.hours) {
        try {
            const parsed = JSON.parse(p!.hours);
            if (parsed && typeof parsed === "object" && DAYS.every(day => parsed[day] &&
                typeof parsed[day].open === "string" && typeof parsed[day].close === "string" &&
                typeof parsed[day].closed === "boolean")) hours = parsed;
        } catch { /* a free-text opening-hours note is rendered below */ }
    }
    const openStatus = hours ? isOpenNow(hours) : null;
    const bookableServices = p!.services.filter(s => s.is_bookable_online);
    const hasGallery = p!.gallery.length > 0;

    return (
        <>
        <div dir="rtl" style={{ minHeight: "100vh", background: "var(--bf-bg)", color: "var(--bf-text)" }}>

            {/* ── Lightbox ── */}
            {lightbox && (
                <div onClick={() => setLightbox(null)}
                    style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.95)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <button onClick={e => { e.stopPropagation(); navLightbox(-1); }}
                        style={{ position: "absolute", right: 16, top: "50%", transform: "translateY(-50%)", background: "rgba(255,255,255,.12)", border: "none", color: "#fff", fontSize: "1.5rem", width: 44, height: 44, borderRadius: "50%", cursor: "pointer" }}>›</button>
                    <img src={lightbox.url} alt="" onClick={e => e.stopPropagation()}
                        style={{ maxWidth: "88vw", maxHeight: "88vh", borderRadius: 16, objectFit: "contain", boxShadow: "0 20px 60px rgba(0,0,0,.6)" }} />
                    <button onClick={e => { e.stopPropagation(); navLightbox(1); }}
                        style={{ position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)", background: "rgba(255,255,255,.12)", border: "none", color: "#fff", fontSize: "1.5rem", width: 44, height: 44, borderRadius: "50%", cursor: "pointer" }}>‹</button>
                    <button onClick={() => setLightbox(null)}
                        style={{ position: "absolute", top: 16, left: 16, background: "rgba(255,255,255,.12)", border: "none", color: "#fff", fontSize: "1.1rem", width: 36, height: 36, borderRadius: "50%", cursor: "pointer" }}>✕</button>
                    <div style={{ position: "absolute", bottom: 16, color: "rgba(255,255,255,.5)", fontSize: "0.8rem" }}>{lightbox.index + 1} / {p!.gallery.length}</div>
                </div>
            )}

            {/* ── Hero ── */}
            <div style={{ position: "relative", height: 320, overflow: "hidden" }}>
                {p!.cover_url ? (
                    <img src={imgUrl(p!.cover_url)} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                    <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 70% 15%, rgb(var(--bf-text-rgb) / .15) 0%, rgb(var(--bf-text-rgb) / .04) 55%, var(--bf-bg) 100%)" }} />
                )}
                {/* The cover fades into the page's own background — the logo and name sit on its lower edge */}
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to bottom,rgb(var(--bf-bg-rgb) / .05) 0%,rgb(var(--bf-bg-rgb) / .4) 50%,rgb(var(--bf-bg-rgb) / .88) 85%,var(--bf-bg) 100%)" }} />

                {/* Back */}
                <Link href="/" style={{ ...HERO_BTN, right: 14 }}>
                    <ArrowRight size={15} aria-hidden /> חזרה
                </Link>

                {/* Share */}
                <button type="button" onClick={() => navigator.share?.({ title: p!.name, url: window.location.href })}
                    style={{ ...HERO_BTN, left: 14, cursor: "pointer" }}>
                    <Share2 size={15} aria-hidden /> שתף
                </button>

                {/* Gallery preview strip (bottom of hero) */}
                {hasGallery && (
                    <div style={{ position: "absolute", bottom: 60, left: 0, right: 0, padding: "0 1rem", display: "flex", justifyContent: "flex-end", gap: "0.4rem", overflowX: "hidden" }}>
                        {p!.gallery.slice(0, 5).map((url, i) => (
                            <div key={i} onClick={() => setLightbox({ url: imgUrl(url), index: i })}
                                style={{ width: 52, height: 52, flexShrink: 0, borderRadius: 12, overflow: "hidden", border: "1px solid rgba(255,255,255,.35)", cursor: "zoom-in" }}>
                                <img src={imgUrl(url)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                            </div>
                        ))}
                        {p!.gallery.length > 5 && (
                            <button type="button" onClick={() => setActiveTab("gallery")}
                                style={{ width: 52, height: 52, flexShrink: 0, borderRadius: 12, border: "1px solid rgba(255,255,255,.35)", background: "rgba(0,0,0,.55)", color: "#fff", fontSize: "0.72rem", fontWeight: 700, cursor: "pointer", backdropFilter: "blur(6px)" }}>
                                +{p!.gallery.length - 5}
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* ── Main content ── */}
            <div style={{ maxWidth: 840, margin: "0 auto", padding: "0 1.25rem 6rem" }}>

                {/* ── Identity: the business's logo on the cover's lower edge ── */}
                <div className="bfx-rise" style={{ display: "flex", gap: "1rem", alignItems: "flex-end", marginTop: -48, marginBottom: "1.4rem", position: "relative", zIndex: 2 }}>
                    {p!.logo_url ? (
                        <div style={{ width: 96, height: 96, flexShrink: 0, borderRadius: 24, background: "#fff", padding: 7, border: "1px solid var(--bf-line)", boxShadow: "0 14px 36px rgba(0,0,0,.7)" }}>
                            <img src={imgUrl(p!.logo_url)} alt={`הלוגו של ${p!.name}`} style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 17, display: "block" }} />
                        </div>
                    ) : (
                        <div style={{ width: 96, height: 96, flexShrink: 0, borderRadius: 24, background: "rgba(0,0,0,.55)", backdropFilter: "blur(10px)", border: "1px solid var(--bf-line)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <BusinessTypeIcon name={p!.business_type_icon} size={42} color="#fff" strokeWidth={1.4} />
                        </div>
                    )}

                    <div style={{ flex: 1, minWidth: 0, paddingBottom: 2 }}>
                        <h1 style={{ fontSize: "1.75rem", fontWeight: 800, color: "var(--bf-text)", margin: "0 0 0.35rem", lineHeight: 1.15, overflowWrap: "anywhere" }}>{p!.name}</h1>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", alignItems: "center", fontSize: "0.82rem", color: "var(--bf-muted)" }}>
                            {/* the field and the city lead to their BizFind pages — "ספרים", "ספרים בראשון לציון" (app/c/) */}
                            {p!.business_type && p!.business_type !== "other"
                                ? <Link href={`/c/${encodeURIComponent(p!.business_type)}`} style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", color: "inherit" }}><BusinessTypeIcon name={p!.business_type_icon} size={14} /> {p!.business_type_label}</Link>
                                : <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}><BusinessTypeIcon name={p!.business_type_icon} size={14} /> {p!.business_type_label}</span>}
                            {p!.city && (p!.business_type && p!.business_type !== "other"
                                ? <Link href={areaPath(p!.business_type, p!.city)} style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", color: "inherit" }}><MapPin size={14} aria-hidden /> {p!.city}</Link>
                                : <span style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}><MapPin size={14} aria-hidden /> {p!.city}</span>)}
                            {openStatus && (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", fontSize: "0.74rem", fontWeight: 700, padding: "0.2rem 0.6rem", borderRadius: 20, background: "var(--bf-glass)", border: "1px solid var(--bf-line)", color: "var(--bf-text)" }}>
                                    <span aria-hidden style={{ width: 7, height: 7, borderRadius: "50%", background: openStatus.open ? "#4ade80" : "#f87171" }} />
                                    {openStatus.label}
                                </span>
                            )}
                        </div>
                        {p!.avg_rating != null && p!.review_count > 0 && (
                            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", marginTop: "0.4rem" }}>
                                <span style={{ color: "#fbbf24", letterSpacing: 1 }}>{"★".repeat(Math.round(p!.avg_rating))}</span>
                                <span style={{ color: "var(--bf-text)", fontWeight: 700, fontSize: "0.85rem" }}>{p!.avg_rating.toFixed(1)}</span>
                                <span style={{ color: "var(--bf-faint)", fontSize: "0.78rem" }}>({p!.review_count} ביקורות)</span>
                            </div>
                        )}
                    </div>
                </div>

                {p!.is_claimed === false && p!.business_id && <ClaimBanner businessId={p!.business_id} phone={p!.phone} />}

                {/* ── The coupon the visitor came with ── */}
                {coupon && (
                    <div role="status" style={{ display: "flex", alignItems: "center", gap: "0.9rem", marginBottom: "1.25rem", padding: "1rem 1.1rem", borderRadius: 18, background: "var(--bf-glass-strong)", border: "1.5px dashed rgb(var(--bf-text-rgb) / .55)" }}>
                        <div style={{ width: 48, height: 48, borderRadius: 14, background: "var(--bf-accent)", color: "var(--bf-on-accent)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Ticket size={24} aria-hidden /></div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 800, fontSize: "1.05rem" }}>יש לך קופון: {coupon.discount_percent}% הנחה</div>
                            <div style={{ color: "var(--bf-muted)", fontSize: "0.84rem", marginTop: 2, lineHeight: 1.5 }}>
                                הקוד <span dir="ltr" style={{ fontWeight: 800, color: "var(--bf-text)", letterSpacing: "0.06em" }}>{coupon.code}</span> — מציגים בקופה או כותבים בבקשת התור
                                {coupon.expires_on ? ` · בתוקף עד ${new Date(coupon.expires_on).toLocaleDateString("he-IL")}` : ""}
                                {coupon.once_per_client ? " · פעם אחת ללקוח" : ""}
                            </div>
                        </div>
                    </div>
                )}

                {/* ── CTA buttons ── */}
                <div className="bfx-rise" style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1.5rem", ["--delay" as string]: "180ms" }}>
                    {p!.is_claimed !== false && !p!.listing_only && (p!.self_booking_enabled ? (
                        <Link href={`/b/${slug}/book`} style={PRIMARY_BTN}>
                            <CalendarDays size={17} aria-hidden /> קביעת תור
                        </Link>
                    ) : (
                        <button type="button" onClick={() => setShowRequestModal(true)} style={PRIMARY_BTN}>
                            <ClipboardList size={17} aria-hidden /> בקש תור
                        </button>
                    ))}
                    {p!.has_classes && (
                        <Link href={`/b/${slug}/classes`} style={GLASS_BTN}>
                            <Users size={17} aria-hidden /> שיעורים
                        </Link>
                    )}
                    {p!.whatsapp && (
                        <a href={`https://wa.me/${p!.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener" style={GLASS_BTN}>
                            <MessageCircle size={17} color="#25d366" aria-hidden /> WhatsApp
                        </a>
                    )}
                    {p!.phone && (
                        <a href={`tel:${p!.phone}`} style={GLASS_BTN}>
                            <Phone size={16} aria-hidden /> התקשר
                        </a>
                    )}
                    {p!.map_link && (
                        <a href={p!.map_link} target="_blank" rel="noopener" style={GLASS_BTN}>
                            <Navigation size={16} aria-hidden /> ניווט
                        </a>
                    )}
                    {p!.instagram && (
                        <a href={p!.instagram} target="_blank" rel="noopener" style={GLASS_BTN}>
                            <Camera size={16} aria-hidden /> Instagram
                        </a>
                    )}
                    {p!.portfolio_link && (
                        <a href={p!.portfolio_link} target="_blank" rel="noopener" style={GLASS_BTN}>
                            <Images size={16} aria-hidden /> תיק עבודות
                        </a>
                    )}
                </div>

                {/* ── Tabs ── */}
                <div style={{ display: "flex", gap: "0.25rem", background: "var(--bf-glass)", border: "1px solid var(--bf-line)", borderRadius: 16, padding: "0.3rem", marginBottom: "1.5rem", overflowX: "auto" }}>
                    {([
                        ["about",    "אודות"],
                        ...(p!.is_claimed !== false && (!p!.listing_only || p!.services.length > 0) ? [["services", `שירותים${p!.services.length > 0 ? ` (${p!.services.length})` : ""}`]] as const : []),
                        ...(hasGallery ? [["gallery", `גלריה (${p!.gallery.length})`]] as const : []),
                        ...(p!.is_claimed !== false ? [["reviews", `ביקורות${p!.review_count > 0 ? ` (${p!.review_count})` : ""}`]] as const : []),
                    ] as [string, string][]).map(([id, label]) => (
                        <button key={id} type="button" onClick={() => setActiveTab(id as any)}
                            style={{ flex: "1 0 auto", padding: "0.55rem 1rem", borderRadius: 12, border: "none", cursor: "pointer", fontWeight: 700, fontSize: "0.84rem", whiteSpace: "nowrap", transition: "background .15s, color .15s", background: activeTab === id ? "var(--bf-accent)" : "transparent", color: activeTab === id ? "var(--bf-on-accent)" : "var(--bf-muted)" }}>
                            {label}
                        </button>
                    ))}
                </div>

                {/* ── Tab: About ── */}
                {activeTab === "about" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                        {/* Description */}
                        {p!.description && (
                            <Card>
                                <SectionTitle icon={BookOpen}>אודות</SectionTitle>
                                <p style={{ color: "var(--bf-muted)", lineHeight: 1.8, fontSize: "0.92rem", margin: 0 }}>{p!.description}</p>
                            </Card>
                        )}

                        {/* Address */}
                        {p!.address && (
                            <Card>
                                <SectionTitle icon={MapPin}>כתובת</SectionTitle>
                                <div style={{ color: "var(--bf-muted)", fontSize: "0.9rem", marginBottom: "0.6rem" }}>{p!.address}</div>
                                {p!.map_link && (
                                    <a href={p!.map_link} target="_blank" rel="noopener"
                                        style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem", color: "var(--bf-text)", fontSize: "0.84rem", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3 }}>
                                        פתח ב-Google Maps ↗
                                    </a>
                                )}
                            </Card>
                        )}

                        {/* Google reviews (unclaimed businesses only — pulled live, not stored) */}
                        {p!.google_reviews && p!.google_reviews.length > 0 && (
                            <Card>
                                <SectionTitle icon={Star}>ביקורות מגוגל</SectionTitle>
                                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                                    {p!.google_reviews.map((r, i) => (
                                        <div key={i} style={{ paddingBottom: i < p!.google_reviews!.length - 1 ? "0.75rem" : 0, borderBottom: i < p!.google_reviews!.length - 1 ? "1px solid var(--bf-line)" : "none" }}>
                                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.25rem" }}>
                                                <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "var(--bf-text)" }}>{r.author || "משתמש גוגל"}</span>
                                                <span style={{ fontSize: "0.72rem", color: "var(--bf-faint)" }}>{r.relative_time}</span>
                                            </div>
                                            {r.rating != null && <div style={{ color: "#fbbf24", fontSize: "0.8rem", marginBottom: "0.25rem" }}>{"★".repeat(Math.round(r.rating))}</div>}
                                            {r.text && <p style={{ color: "var(--bf-muted)", fontSize: "0.85rem", lineHeight: 1.6, margin: 0 }}>{r.text}</p>}
                                        </div>
                                    ))}
                                </div>
                            </Card>
                        )}

                        {/* Hours — legacy and owner-entered free text is shown without guessing "open now". */}
                        {!hours && p!.hours && (
                            <Card><SectionTitle icon={Clock}>שעות פתיחה</SectionTitle>
                                <p style={{whiteSpace:"pre-line",color:"var(--bf-muted)",lineHeight:1.6}}>{p!.hours}</p>
                            </Card>
                        )}
                        {hours && (
                            <Card>
                                <SectionTitle icon={Clock}>שעות פתיחה</SectionTitle>
                                <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                                    {DAYS.map(day => {
                                        const d = hours![day];
                                        const todayIdx = new Date().getDay();
                                        const isToday = DAYS[todayIdx] === day;
                                        return (
                                            <div key={day} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.45rem 0.75rem", borderRadius: 10, background: isToday ? "var(--bf-glass-strong)" : "rgb(var(--bf-text-rgb) / .025)", border: isToday ? "1px solid rgb(var(--bf-text-rgb) / .3)" : "1px solid transparent" }}>
                                                <span style={{ fontSize: "0.86rem", fontWeight: isToday ? 800 : 500, color: isToday ? "var(--bf-text)" : "var(--bf-muted)" }}>{DAY_LABELS[day]}{isToday ? " · היום" : ""}</span>
                                                <span dir="ltr" style={{ fontSize: "0.84rem", fontWeight: 600, fontVariantNumeric: "tabular-nums", color: d.closed ? "var(--bf-danger)" : "var(--bf-text)" }}>
                                                    {d.closed ? "סגור" : `${d.open} – ${d.close}`}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </Card>
                        )}

                        {/* Team */}
                        {p!.artists.length > 0 && (
                            <Card>
                                <SectionTitle icon={Users}>הצוות</SectionTitle>
                                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                                    {p!.artists.map(a => (
                                        <div key={a.id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", background: "var(--bf-glass)", border: "1px solid var(--bf-line)", borderRadius: 12, padding: "0.4rem 0.8rem 0.4rem 0.4rem" }}>
                                            <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--bf-accent)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.78rem", fontWeight: 800, color: "var(--bf-on-accent)" }}>
                                                {a.name.charAt(0)}
                                            </div>
                                            <span style={{ fontWeight: 600, fontSize: "0.88rem", color: "var(--bf-text)" }}>{a.name}</span>
                                        </div>
                                    ))}
                                </div>
                            </Card>
                        )}
                    </div>
                )}

                {/* ── Tab: Services ── */}
                {activeTab === "services" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
                        {p!.services.length === 0 ? (
                            <div style={{ textAlign: "center", padding: "3rem", color: "var(--bf-faint)" }}>אין שירותים להצגה</div>
                        ) : p!.services.map(s => (
                            <div key={s.id} data-reveal="" style={{ background: "var(--bf-glass)", border: "1px solid var(--bf-line)", borderRadius: 18, padding: "1rem 1.1rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", position: "relative", overflow: "hidden" }}>
                                {/* Color stripe */}
                                <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 4, background: s.color || "var(--bf-accent)", borderRadius: "0 18px 18px 0" }} />
                                <div style={{ flex: 1, paddingRight: "0.5rem" }}>
                                    <div style={{ fontWeight: 700, fontSize: "0.96rem", color: "var(--bf-text)", marginBottom: "0.2rem" }}>{s.name}</div>
                                    {s.description && <div style={{ color: "var(--bf-muted)", fontSize: "0.8rem", lineHeight: 1.5 }}>{s.description}</div>}
                                    {s.is_bookable_online && <span style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", marginTop: "0.4rem", fontSize: "0.7rem", fontWeight: 700, color: "var(--bf-text)", background: "var(--bf-glass-strong)", border: "1px solid var(--bf-line)", borderRadius: 8, padding: "0.15rem 0.5rem" }}><Check size={12} aria-hidden /> ניתן להזמנה</span>}
                                </div>
                                <div style={{ textAlign: "left", flexShrink: 0 }}>
                                    {s.duration_minutes > 0 && <div style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", color: "var(--bf-faint)", fontSize: "0.78rem", marginBottom: "0.2rem" }}><Clock size={12} aria-hidden /> {s.duration_varies ? "משך משתנה" : dur(s.duration_minutes)}</div>}
                                    {s.price_ils > 0 && <div style={{ color: "var(--bf-text)", fontWeight: 800, fontSize: "1.08rem", fontVariantNumeric: "tabular-nums" }}>₪{s.price_ils}</div>}
                                </div>
                            </div>
                        ))}

                        {p!.self_booking_enabled && bookableServices.length > 0 && (
                            <Link href={`/b/${slug}/book`} style={{ ...PRIMARY_BTN, justifyContent: "center", marginTop: "0.5rem", padding: "0.9rem", borderRadius: 16 }}>
                                <CalendarDays size={17} aria-hidden /> קביעת תור עכשיו
                            </Link>
                        )}
                    </div>
                )}

                {/* ── Tab: Gallery ── */}
                {activeTab === "gallery" && hasGallery && (
                    <div>
                        {/* Masonry-style: first photo big, rest smaller */}
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.5rem" }}>
                            {p!.gallery.map((url, i) => (
                                <div key={i}
                                    onClick={() => setLightbox({ url: imgUrl(url), index: i })}
                                    style={{
                                        gridColumn: i === 0 ? "1 / 3" : undefined,
                                        gridRow: i === 0 ? "1 / 3" : undefined,
                                        borderRadius: 14, overflow: "hidden",
                                        aspectRatio: i === 0 ? "1.2" : "1",
                                        cursor: "zoom-in", background: "var(--bf-surface)",
                                    }}>
                                    <img src={imgUrl(url)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", transition: "transform .25s" }}
                                        onMouseEnter={e => (e.currentTarget.style.transform = "scale(1.04)")}
                                        onMouseLeave={e => (e.currentTarget.style.transform = "")}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ── Tab: Reviews ── */}
                {activeTab === "reviews" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
                        {/* Summary bar */}
                        {p!.avg_rating != null && p!.review_count > 0 && (
                            <Card>
                                <div style={{ display: "flex", alignItems: "center", gap: "1.25rem" }}>
                                    <div style={{ textAlign: "center" }}>
                                        <div style={{ fontSize: "2.8rem", fontWeight: 900, color: "#fbbf24", lineHeight: 1 }}>{p!.avg_rating.toFixed(1)}</div>
                                        <div style={{ color: "#fbbf24", fontSize: "1rem" }}>{"★".repeat(Math.round(p!.avg_rating))}</div>
                                        <div style={{ color: "var(--bf-faint)", fontSize: "0.72rem", marginTop: "0.2rem" }}>{p!.review_count} ביקורות</div>
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        {[5,4,3,2,1].map(n => {
                                            const cnt = p!.reviews.filter(r => r.rating === n).length;
                                            const pct = p!.review_count > 0 ? (cnt / p!.review_count) * 100 : 0;
                                            return (
                                                <div key={n} style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.2rem" }}>
                                                    <span style={{ fontSize: "0.72rem", color: "var(--bf-faint)", width: 8, flexShrink: 0 }}>{n}</span>
                                                    <div style={{ flex: 1, height: 6, background: "rgb(var(--bf-text-rgb) / .08)", borderRadius: 3, overflow: "hidden" }}>
                                                        <div style={{ height: "100%", width: `${pct}%`, background: "#fbbf24", borderRadius: 3, transition: "width .4s" }} />
                                                    </div>
                                                    <span style={{ fontSize: "0.68rem", color: "var(--bf-faint)", width: 20, textAlign: "left" }}>{cnt}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </Card>
                        )}

                        {/* Add review — signed in; a writer the platform barred can't */}
                        {p!.viewer?.barred ? (
                            <div style={{ textAlign: "center", color: "var(--bf-faint)", fontSize: "0.84rem", padding: "0.5rem" }}>החשבון שלך חסום מכתיבת ביקורות.</div>
                        ) : !submitted && (
                            <button type="button" onClick={openReviewForm}
                                style={{ ...GLASS_BTN, justifyContent: "center", width: "100%", cursor: "pointer" }}>
                                {showReview ? "ביטול" : <><PenLine size={16} aria-hidden /> כתוב ביקורת</>}
                            </button>
                        )}
                        {submitted && (
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.4rem", background: "rgba(74,222,128,.08)", border: "1px solid rgba(74,222,128,.25)", borderRadius: 14, padding: "0.9rem 1rem", color: "#4ade80", fontSize: "0.88rem" }}>
                                <Check size={16} aria-hidden /> תודה! הביקורת נשלחה לאישור.
                            </div>
                        )}
                        {reviewNote && (
                            <div role="status" style={{ ...GLASS_CARD, borderRadius: 14, padding: "0.9rem 1rem", color: "var(--bf-muted)", fontSize: "0.86rem", textAlign: "center" }}>
                                {reviewNote}
                            </div>
                        )}
                        {showReview && (
                            <Card>
                                <SectionTitle>כתוב ביקורת</SectionTitle>
                                <div style={{ marginBottom: "0.75rem" }}>
                                    <label style={labelStyle}>השם שיופיע בביקורת</label>
                                    <input value={reviewForm.client_name} onChange={e => setReviewForm(f => ({ ...f, client_name: e.target.value }))}
                                        style={reviewInputStyle}
                                        onFocus={e => e.target.style.borderColor = "var(--bf-text)"}
                                        onBlur={e => e.target.style.borderColor = "rgb(var(--bf-text-rgb) / .12)"}
                                        placeholder="למשל: יעל כ." />
                                </div>
                                <div style={{ marginBottom: "0.75rem" }}>
                                    <label style={labelStyle}>דירוג</label>
                                    <div style={{ display: "flex", gap: "0.1rem" }}>
                                        {[1,2,3,4,5].map(n => (
                                            <button key={n} type="button" onClick={() => setReviewForm(f => ({ ...f, rating: n }))}
                                                style={{ background: "none", border: "none", fontSize: "1.9rem", cursor: "pointer", color: n <= reviewForm.rating ? "#fbbf24" : "rgb(var(--bf-text-rgb) / .2)", padding: "0 0.1rem", transition: "color .1s" }}>★</button>
                                        ))}
                                    </div>
                                </div>
                                <div style={{ marginBottom: "1rem" }}>
                                    <label style={labelStyle}>תגובה (אופציונלי)</label>
                                    <textarea value={reviewForm.comment} onChange={e => setReviewForm(f => ({ ...f, comment: e.target.value }))}
                                        rows={3} placeholder="שתפו את החוויה שלכם..."
                                        style={{ ...reviewInputStyle, resize: "vertical", lineHeight: 1.6 }}
                                        onFocus={e => e.target.style.borderColor = "var(--bf-text)"}
                                        onBlur={e => e.target.style.borderColor = "rgb(var(--bf-text-rgb) / .12)"}
                                    />
                                </div>
                                {needsRules && (
                                    <label style={{ display: "flex", alignItems: "flex-start", gap: "0.5rem", color: "var(--bf-muted)", fontSize: "0.8rem", lineHeight: 1.6, marginBottom: "0.9rem", cursor: "pointer" }}>
                                        <input type="checkbox" checked={acceptRules} onChange={e => setAcceptRules(e.target.checked)}
                                            style={{ marginTop: "0.3rem", accentColor: "var(--bf-accent)", flexShrink: 0 }} />
                                        <span>
                                            אני מסכים/ה ל<a href="/terms#reviews" target="_blank" rel="noopener" style={{ color: "var(--bf-text)", textUnderlineOffset: 3 }}>כללי הביקורות</a>:
                                            {" "}בלי תוכן פוגעני, מעליב או שקרי. ביקורת כזו תימחק, ומי שכתב/ה אותה ייחסם/תיחסם.
                                        </span>
                                    </label>
                                )}
                                {reviewError && <div role="alert" style={{ color: "var(--bf-danger)", fontSize: "0.85rem", marginBottom: "0.6rem" }}>{reviewError}</div>}
                                <button type="button" onClick={submitReview} disabled={submitting || (needsRules && !acceptRules)}
                                    style={{ ...PRIMARY_BTN, opacity: submitting || (needsRules && !acceptRules) ? 0.6 : 1 }}>
                                    {submitting ? "שולח..." : <><Send size={15} aria-hidden /> שלח ביקורת</>}
                                </button>
                            </Card>
                        )}

                        {/* Reviews list */}
                        {p!.reviews.length === 0 ? (
                            <div style={{ textAlign: "center", padding: "2.5rem", color: "var(--bf-faint)", border: "1px dashed var(--bf-line)", borderRadius: 16 }}>
                                <MessageCircle size={30} strokeWidth={1.5} aria-hidden style={{ marginBottom: "0.5rem" }} />
                                <div>אין ביקורות עדיין — היה ראשון!</div>
                            </div>
                        ) : p!.reviews.map(r => (
                            <div key={r.id} style={{ background: "var(--bf-glass)", border: "1px solid var(--bf-line)", borderRadius: 16, padding: "1rem 1.1rem" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.4rem" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                                        <div style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--bf-accent)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.8rem", fontWeight: 800, color: "var(--bf-on-accent)" }}>
                                            {r.client_name.charAt(0)}
                                        </div>
                                        <span style={{ fontWeight: 700, fontSize: "0.9rem" }}>{r.client_name}</span>
                                    </div>
                                    <div style={{ color: "#fbbf24", fontSize: "0.82rem" }}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</div>
                                </div>
                                {r.comment && <p style={{ color: "var(--bf-muted)", fontSize: "0.86rem", lineHeight: 1.65, margin: 0 }}>{r.comment}</p>}
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", color: "var(--bf-faint)", fontSize: "0.7rem", marginTop: "0.4rem" }}>
                                    <span>{new Date(r.created_at).toLocaleDateString("he-IL")}</span>
                                    {r.mine ? <span>הביקורת שלך</span> : (
                                        <span style={{ display: "flex", gap: "0.85rem" }}>
                                            <button type="button" onClick={() => startActing(r.id, "report")} style={REVIEW_ACTION}><Flag size={12} aria-hidden /> דיווח</button>
                                            <button type="button" onClick={() => startActing(r.id, "block")} style={REVIEW_ACTION}><Ban size={12} aria-hidden /> חסימה</button>
                                        </span>
                                    )}
                                </div>
                                {acting?.id === r.id && (
                                    <div role="alertdialog" style={{ borderTop: "1px solid var(--bf-line)", marginTop: "0.7rem", paddingTop: "0.7rem" }}>
                                        {acting.kind === "report" ? (<>
                                            <div style={{ fontWeight: 700, fontSize: "0.84rem", marginBottom: "0.5rem" }}>למה לדווח על הביקורת?</div>
                                            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                                                {REPORT_REASONS.map(([key, label]) => (
                                                    <button key={key} type="button" disabled={actingBusy} onClick={() => actOnReview(r.id, "report", key)}
                                                        style={{ ...GLASS_BTN, fontSize: "0.8rem", padding: "0.45rem 0.8rem", cursor: "pointer" }}>{label}</button>
                                                ))}
                                            </div>
                                        </>) : (<>
                                            <div style={{ fontSize: "0.84rem", color: "var(--bf-muted)", marginBottom: "0.5rem" }}>לא תראו יותר ביקורות של {r.client_name}.</div>
                                            <button type="button" disabled={actingBusy} onClick={() => actOnReview(r.id, "block")}
                                                style={{ ...GLASS_BTN, fontSize: "0.8rem", padding: "0.45rem 0.8rem", cursor: "pointer" }}>
                                                <Ban size={13} aria-hidden /> חסימת הכותב/ת
                                            </button>
                                        </>)}
                                        <button type="button" onClick={() => setActing(null)} style={{ ...REVIEW_ACTION, marginTop: "0.65rem" }}>ביטול</button>
                                    </div>
                                )}
                            </div>
                        ))}

                        {p!.review_link_google && (
                            <a href={p!.review_link_google} target="_blank" rel="noopener"
                                style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.35rem", color: "var(--bf-muted)", fontSize: "0.84rem", textDecoration: "none", padding: "0.5rem" }}>
                                <Star size={14} aria-hidden /> כתוב ביקורת ב-Google ↗
                            </a>
                        )}
                    </div>
                )}
            </div>

            {/* ── Floating bottom bar (mobile) ── */}
            {p!.self_booking_enabled && (
                <div style={{ position: "fixed", bottom: "calc(60px + env(safe-area-inset-bottom, 0px))", left: 0, right: 0, padding: "0.65rem 1.25rem", background: "rgb(var(--bf-bg-rgb) / .88)", backdropFilter: "blur(16px)", borderTop: "1px solid var(--bf-line)", display: "flex", gap: "0.6rem", zIndex: 50 }}>
                    <Link href={`/b/${slug}/book`} style={{ ...PRIMARY_BTN, flex: 1, justifyContent: "center", padding: "0.8rem" }}>
                        <CalendarDays size={17} aria-hidden /> קביעת תור
                    </Link>
                    {p!.whatsapp && (
                        <a href={`https://wa.me/${p!.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener"
                            aria-label="WhatsApp" style={{ ...GLASS_BTN, justifyContent: "center", padding: "0.8rem 1rem" }}>
                            <MessageCircle size={18} color="#25d366" aria-hidden />
                        </a>
                    )}
                    {p!.phone && (
                        <a href={`tel:${p!.phone}`}
                            aria-label="התקשר" style={{ ...GLASS_BTN, justifyContent: "center", padding: "0.8rem 1rem" }}>
                            <Phone size={18} aria-hidden />
                        </a>
                    )}
                </div>
            )}
        </div>

        {showRequestModal && !p!.listing_only && (
            <RequestModal
                slug={slug}
                studioName={p!.name}
                services={p!.services.map(s => s.name)}
                startNotes={couponNote(slug)}
                onClose={() => setShowRequestModal(false)}
            />
        )}

        {authFor && (
            <AuthModal
                onClose={() => setAuthFor(null)}
                onSuccess={c => {
                    const next = authFor;
                    setAuthFor(null);
                    loadProfile().catch(() => {});
                    if (next === "review") {
                        setReviewForm(f => ({ ...f, client_name: f.client_name || c.full_name || "" }));
                        setShowReview(true);
                    } else setActing(next);
                }}
            />
        )}
        </>
    );
}

// ── Request Modal ─────────────────────────────────────────────────────────────

function RequestModal({ slug, studioName, services, startNotes, onClose }: {
    slug: string; studioName: string; services: string[]; startNotes: string; onClose: () => void;
}) {
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [service, setService] = useState("");
    const [notes, setNotes] = useState(startNotes);
    const [loading, setLoading] = useState(false);
    const [done, setDone] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    const API = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

    const submit = async () => {
        if (!name.trim() || !phone.trim()) { setErr("שם וטלפון נדרשים"); return; }
        setLoading(true); setErr(null);
        try {
            const r = await fetch(`${API}/api/book/${slug}/request`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ client_name: name.trim(), client_phone: phone.trim(), service_name: service || undefined, notes: notes || undefined }),
            });
            if (!r.ok) { const e = await r.json(); throw new Error(e.detail || "שגיאה"); }
            setDone(true);
        } catch (e: unknown) { setErr((e as Error).message); }
        finally { setLoading(false); }
    };

    return (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.75)", zIndex: 9999, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
            onClick={e => e.target === e.currentTarget && onClose()}>
            <div style={{ background: "var(--bf-surface)", border: "1px solid var(--bf-line)", borderBottom: "none", borderRadius: "22px 22px 0 0", width: "100%", maxWidth: 480, padding: "1.5rem", color: "var(--bf-text)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
                    <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 800, fontSize: "1.1rem" }}><ClipboardList size={19} aria-hidden /> בקשת תור</div>
                        <div style={{ color: "var(--bf-faint)", fontSize: "0.8rem", marginTop: "0.2rem" }}>{studioName} יחזור אליך בהקדם</div>
                    </div>
                    <button type="button" onClick={onClose} aria-label="סגור" style={{ background: "none", border: "none", color: "var(--bf-faint)", fontSize: "1.5rem", cursor: "pointer" }}>×</button>
                </div>

                {done ? (
                    <div style={{ textAlign: "center", padding: "2rem 0" }}>
                        <div style={{ width: 56, height: 56, margin: "0 auto 0.75rem", borderRadius: "50%", background: "var(--bf-accent)", color: "var(--bf-on-accent)", display: "flex", alignItems: "center", justifyContent: "center" }}><Check size={28} aria-hidden /></div>
                        <div style={{ fontWeight: 800, fontSize: "1.1rem", marginBottom: "0.5rem" }}>הבקשה נשלחה!</div>
                        <div style={{ color: "var(--bf-muted)", fontSize: "0.88rem", marginBottom: "1.5rem" }}>העסק יצור איתך קשר בקרוב</div>
                        <button type="button" onClick={onClose}
                            style={{ ...PRIMARY_BTN, margin: "0 auto", padding: "0.75rem 2rem" }}>
                            סגור
                        </button>
                    </div>
                ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                            <div>
                                <label style={reqLabel}>שם מלא *</label>
                                <input value={name} onChange={e => setName(e.target.value)} placeholder="שם פרטי ומשפחה" style={reqInput} />
                            </div>
                            <div>
                                <label style={reqLabel}>טלפון *</label>
                                <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="050..." type="tel" dir="ltr" style={reqInput} />
                            </div>
                        </div>
                        {services.length > 0 && (
                            <div>
                                <label style={reqLabel}>שירות מבוקש</label>
                                <select value={service} onChange={e => setService(e.target.value)} style={reqInput}>
                                    <option value="" style={OPTION_STYLE}>בחר שירות...</option>
                                    {services.map(s => <option key={s} value={s} style={OPTION_STYLE}>{s}</option>)}
                                </select>
                            </div>
                        )}
                        <div>
                            <label style={reqLabel}>הערות (זמן מועדף, פרטים נוספים)</label>
                            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3}
                                placeholder="לדוגמה: מחפש תור בערב, עדיפות יום חמישי..."
                                style={{ ...reqInput, resize: "vertical", height: 72 }} />
                        </div>
                        {err && <p style={{ color: "var(--bf-danger)", fontSize: "0.8rem", margin: 0 }}>{err}</p>}
                        <button type="button" onClick={submit} disabled={loading}
                            style={{ ...PRIMARY_BTN, justifyContent: "center", padding: "0.9rem", fontSize: "0.95rem", opacity: loading ? 0.7 : 1 }}>
                            {loading ? "שולח..." : <><Send size={16} aria-hidden /> שלח בקשה</>}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

const reqLabel: React.CSSProperties = { display: "block", color: "var(--bf-muted)", fontSize: "0.75rem", fontWeight: 600, marginBottom: "0.3rem" };
// colorScheme: "var(--bf-scheme)" matters specifically for the <select> that reuses this
// style — a <select>'s open dropdown/options list is rendered by the browser's
// native form-control chrome, which ignores this object's own background/color
// and defaults to a light popup (barely-visible text) unless told the
// surrounding UI is dark.
const reqInput: React.CSSProperties = { width: "100%", background: "rgb(var(--bf-text-rgb) / .07)", border: "1px solid rgb(var(--bf-text-rgb) / .12)", borderRadius: 10, padding: "0.65rem 0.85rem", color: "var(--bf-text)", fontSize: "0.9rem", outline: "none", boxSizing: "border-box", colorScheme: "var(--bf-scheme)" };
// ── UI helpers ────────────────────────────────────────────────────────────────

const reviewInputStyle: React.CSSProperties = {
    width: "100%", background: "rgb(var(--bf-text-rgb) / .06)", border: "1.5px solid rgb(var(--bf-text-rgb) / .12)",
    borderRadius: 12, padding: "0.65rem 0.85rem", color: "var(--bf-text)", fontSize: "0.9rem",
    outline: "none", boxSizing: "border-box", transition: "border-color .2s",
};
const labelStyle: React.CSSProperties = {
    display: "block", color: "var(--bf-muted)", fontSize: "0.78rem", marginBottom: "0.3rem", fontWeight: 600,
};
// the small "report" / "block" under each review
const REVIEW_ACTION: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", gap: "0.25rem", background: "none", border: "none", padding: 0,
    color: "var(--bf-faint)", fontSize: "0.72rem", cursor: "pointer",
};
// why a review is reported — the same keys as the server (app/services/review_moderation.REASONS)
const REPORT_REASONS = [["offensive", "פוגעני או מעליב"], ["spam", "ספאם או פרסומת"], ["false", "לא אמיתי"], ["other", "אחר"]] as const;

// The back / share buttons on the cover.
const HERO_BTN: React.CSSProperties = {
    position: "absolute", top: 14, display: "inline-flex", alignItems: "center", gap: "0.3rem", background: "rgba(0,0,0,.45)", backdropFilter: "blur(10px)",
    color: "#fff", textDecoration: "none", padding: "0.42rem 0.85rem", borderRadius: 12, fontSize: "0.82rem", border: "1px solid rgba(255,255,255,.2)", fontWeight: 600,
};

function Card({ children }: { children: React.ReactNode }) {
    return (
        <div data-reveal="" style={{ ...GLASS_CARD, padding: "1.25rem" }}>
            {children}
        </div>
    );
}
function SectionTitle({ children, icon: Icon }: { children: React.ReactNode; icon?: LucideIcon }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", fontWeight: 800, fontSize: "0.98rem", color: "var(--bf-text)", marginBottom: "0.85rem" }}>
            {Icon && <Icon size={17} aria-hidden style={{ color: "rgb(var(--bf-text-rgb) / .6)" }} />}{children}
        </div>
    );
}
