"use client";
import PickerBox from "@/components/ui/picker-box";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/lib/toast";

import { useEffect, useState } from "react";
import Link from "next/link";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import BusinessTypeIcon from "@/components/BusinessTypeIcon";
import BusinessWords from "@/components/BusinessWords";
import { refreshTerms } from "@/lib/useTerms";
import { apiFetch } from "@/lib/api";
import confetti from "canvas-confetti";
import LandingPageTemplate from "@/components/LandingPageTemplate";
import { usePlatformTheme } from "@/lib/usePlatformTheme";
import { HIDE_BOOKING_BANNER_KEY } from "@/lib/localPrefs";
import StaffReminderRulesSettings from "@/components/StaffReminderRulesSettings";
import MySessionsSettings from "@/components/MySessionsSettings";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import PinModal from "@/components/PinModal";
import DeleteAccountSettings from "@/components/DeleteAccountSettings";
import { Building2, CalendarDays, CircleCheck, Flag, Globe, ImageIcon, KeyRound, LockKeyhole, Mail, Palette, Plug, Shapes, SlidersHorizontal, Sparkles, Upload, User, UserRound, Wallet } from "lucide-react";
import PlanLock from "@/components/PlanLock";
import { usePlan } from "@/lib/usePlan";

import { tx, intl } from "@/lib/i18n";
// logo_filename may be a bare local filename or a full Cloudinary URL —
// only prefix with /uploads/ for the former.
function logoSrc(filename: string | null | undefined): string | null {
    if (!filename) return null;
    if (filename.startsWith("http")) return filename;
    return `${process.env.NEXT_PUBLIC_API_BASE || ""}/uploads/${filename}`;
}

type Settings = {
    aftercare_message?: string | null;
    review_link_google?: string | null;
    review_link_instagram?: string | null;
    review_link_facebook?: string | null;
    review_link_whatsapp?: string | null;
    aftercare_delay_minutes: number;
    points_per_done_appointment: number;
    points_on_signup: number;
    points_percent_per_payment: number;
    vat_percent: number;
    income_tax_percent: number;
    social_security_percent: number;

    bit_link?: string | null;
    paybox_link?: string | null;

    welcome_wa_template?: string | null;
    welcome_email_template?: string | null;
    confirm_wa_template?: string | null;
    confirm_email_template?: string | null;
    reminder_wa_template?: string | null;
    reminder_email_template?: string | null;
    reminder_3day_wa_template?: string | null;
    reminder_7day_wa_template?: string | null;
    post_payment_wa_template?: string | null;
    post_payment_email_template?: string | null;
    reschedule_wa_template?: string | null;
    reschedule_email_template?: string | null;
    cancel_wa_template?: string | null;
    cancel_email_template?: string | null;
    deposit_request_wa_template?: string | null;
    deposit_approved_wa_template?: string | null;
    points_redeem_wa_template?: string | null;
    points_balance_wa_template?: string | null;
    non_member_wa_template?: string | null;
    club_invite_enabled?: boolean;
    club_invite_delay_minutes?: number;
    same_day_reminder_wa_template?: string | null;
    same_day_reminder_enabled?: boolean;
    reminder_1_day_enabled?: boolean;
    reminder_3_days_enabled?: boolean;
    reminder_7_days_enabled?: boolean;

    birthday_wa_template?: string | null;
    birthday_email_template?: string | null;
    birthday_benefit_percent: number;
    birthday_automation_enabled: boolean;      // on/off of the whole birthday benefit (app/services/service_switches.py)
    block_shabbat_messages: boolean;

    // the owner's on/off for each service — all start on (app/services/service_switches.py)
    aftercare_enabled?: boolean;
    club_join_gift_enabled?: boolean;
    cashback_enabled?: boolean;
    gift_card_sales_enabled?: boolean;
    gift_voucher_design_enabled?: boolean;

    gift_card_bonus_enabled: boolean;
    gift_card_bonus_threshold_cents: number;
    gift_card_bonus_percent: number;
    gift_card_min_amount_cents: number;
    gift_card_max_amount_cents: number;
    gift_voucher_theme: string;
    gift_card_validity_months: number;
    optout_page_message?: string | null;
    points_celebration_enabled: boolean;
    points_celebration_threshold_cents: number;
    show_service_icons?: boolean;         // the services' icons next to them (lib/serviceIcons), on unless turned off

    whatsapp_provider?: string | null;
    whatsapp_api_key?: string | null;
    whatsapp_instance_id?: string | null;

    resend_api_key?: string | null;
    resend_from_email?: string | null;

    theme_primary_color: string;
    theme_secondary_color: string;
    logo_filename?: string | null;

    landing_page_active_template: number;
    landing_page_title: string;
    landing_page_description: string;
    landing_page_title_font: string;
    landing_page_desc_font: string;
    landing_page_bg_image?: string | null;
    landing_page_image_1?: string | null;
    landing_page_image_2?: string | null;
    landing_page_image_3?: string | null;

    ai_generations_count: number;
    ai_generations_reset_date: string | null;

    google_calendar_client_id?: string | null;
    google_calendar_client_secret?: string | null;
    google_calendar_refresh_token?: string | null;

    calendar_start_hour?: string;
    calendar_end_hour?: string;
    work_days?: number[];
    self_booking_enabled?: boolean;
    self_booking_slot_minutes?: number;
    marketplace_visible?: boolean;
    marketplace_city?: string | null;
    marketplace_description?: string | null;
    marketplace_cover_url?: string | null;
    marketplace_phone?: string | null;
    marketplace_instagram?: string | null;
    marketplace_facebook?: string | null;
    marketplace_tiktok?: string | null;
    marketplace_youtube?: string | null;
    marketplace_website?: string | null;
    marketplace_whatsapp?: string | null;
    marketplace_hours?: string | null;
    notification_phone?: string | null;

    studio_slug?: string | null;

    // Studio info & policy
    studio_address?: string | null;
    studio_map_link?: string | null;
    studio_portfolio_link?: string | null;
    bank_name?: string | null;
    bank_branch?: string | null;
    bank_account?: string | null;
    cancellation_free_days: number;
    deposit_lock_days: number;
    deposit_fixed_amount_ils: number;
    deposit_min_duration_minutes: number | null;
};

// index = 0 Sunday … 6 Saturday, like the server's work_days
const WORK_DAY_LABELS = [tx("ראשון"), tx("שני"), tx("שלישי"), tx("רביעי"), tx("חמישי"), tx("שישי"), tx("שבת")];
const DEFAULT_WORK_DAYS = [0, 1, 2, 3, 4, 5];

// ── Business Type Icons map ───────────────────────────────────────────────────
// ── Marketplace Tab Component ─────────────────────────────────────────────────
function MarketplaceTab({ settings, handleChange, apiFetch }: { settings: any; handleChange: (k: any, v: any) => void; apiFetch: typeof import("@/lib/api").apiFetch }) {
    // reviews to handle: reported by a BizFind customer (shown — keep or delete), then waiting for approval
    const [pendingReviews, setPendingReviews] = useState<{ id: string; client_name: string; rating: number; comment: string | null; created_at: string;
                                                           is_approved: boolean; reports: number; reasons: string[] }[]>([]);
    const [reviewsLoading, setReviewsLoading] = useState(false);
    const [reviewsLoaded, setReviewsLoaded] = useState(false);

    // Gallery
    const [gallery, setGallery] = useState<{ id: string; url: string; caption: string | null }[]>([]);
    const [galleryLoading, setGalleryLoading] = useState(false);
    const [uploading, setUploading] = useState(false);

    // Business type
    const [btOptions, setBtOptions] = useState<{ value: string; label: string; icon: string }[]>([]);
    const [currentBt, setCurrentBt] = useState<string>("");
    const [btSaving, setBtSaving] = useState(false);

    // Cover upload
    const [coverUploading, setCoverUploading] = useState(false);

    const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

    useEffect(() => {
        loadReviews();
        loadGallery();
        apiFetch<{ current: string; options: { value: string; label: string; icon: string }[] }>("/api/studio/upload/business-type-options")
            .then(d => { setCurrentBt(d.current); setBtOptions(d.options); })
            .catch(() => {});
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const loadReviews = async () => {
        if (reviewsLoaded) return;
        setReviewsLoading(true);
        try {
            const data = await apiFetch<typeof pendingReviews>("/api/marketplace/my/reviews/pending");
            setPendingReviews(data);
            setReviewsLoaded(true);
        } catch { setPendingReviews([]); setReviewsLoaded(true); }
        finally { setReviewsLoading(false); }
    };

    const loadGallery = async () => {
        setGalleryLoading(true);
        try {
            const data = await apiFetch<typeof gallery>("/api/studio/upload/gallery");
            setGallery(data);
        } catch { setGallery([]); }
        finally { setGalleryLoading(false); }
    };

    const approveReview = async (id: string) => {
        await apiFetch(`/api/marketplace/my/reviews/${id}/approve`, { method: "POST" });
        setPendingReviews(r => r.filter(x => x.id !== id));
    };

    const deleteReview = async (id: string) => {
        await apiFetch(`/api/marketplace/my/reviews/${id}`, { method: "DELETE" });
        setPendingReviews(r => r.filter(x => x.id !== id));
    };

    // a reported review the business looked at and keeps — its reports are closed
    const keepReview = async (id: string) => {
        await apiFetch(`/api/marketplace/my/reviews/${id}/keep`, { method: "POST" });
        setPendingReviews(r => r.filter(x => x.id !== id));
    };

    const uploadGalleryPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploading(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const { getToken } = await import("@/lib/api");
            const res = await fetch(`${API_BASE}/api/studio/upload/gallery`, {
                method: "POST",
                headers: { Authorization: `Bearer ${getToken()}` },
                body: fd,
            });
            if (!res.ok) throw new Error(await res.text());
            const photo = await res.json();
            setGallery(g => [...g, photo]);
        } catch (err: any) { alert(err.message || tx("שגיאה בהעלאה")); }
        finally { setUploading(false); e.target.value = ""; }
    };

    const deleteGalleryPhoto = async (id: string) => {
        await apiFetch(`/api/studio/upload/gallery/${id}`, { method: "DELETE" });
        setGallery(g => g.filter(x => x.id !== id));
    };

    const uploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setCoverUploading(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const { getToken } = await import("@/lib/api");
            const res = await fetch(`${API_BASE}/api/studio/upload/cover`, {
                method: "POST",
                headers: { Authorization: `Bearer ${getToken()}` },
                body: fd,
            });
            if (!res.ok) throw new Error(await res.text());
            const { url } = await res.json();
            handleChange("marketplace_cover_url", url);
        } catch (err: any) { alert(err.message || tx("שגיאה בהעלאה")); }
        finally { setCoverUploading(false); e.target.value = ""; }
    };

    const saveBt = async (bt: string) => {
        setBtSaving(true);
        setCurrentBt(bt);
        try {
            await apiFetch("/api/studio/upload/business-type", {
                method: "PATCH",
                body: JSON.stringify({ business_type: bt }),
            });
            refreshTerms();   // another field has other words
        } catch { } finally { setBtSaving(false); }
    };

    const slug = settings.studio_slug;

    return (
        <div className="space-y-6">

            {/* Business Type */}
            <div className="bg-white rounded-card border border-line shadow-raised p-6">
                <h3 className="text-lg font-bold text-ink mb-1">{tx("סוג העסק")}</h3>
                <p className="text-sm text-ink-muted mb-4">{tx("מגדיר את הקטגוריה שלך ב-Marketplace ואת ברירות המחדל של השירותים")}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {btOptions.map(opt => (
                        <button
                            key={opt.value}
                            type="button"
                            onClick={() => saveBt(opt.value)}
                            className={`flex flex-col items-center gap-1 p-3 rounded-control border-2 text-sm font-semibold transition-all ${
                                currentBt === opt.value
                                    ? "border-brand-text bg-brand-soft text-brand-text"
                                    : "border-line hover:border-brand/25 text-ink-muted"
                            }`}
                        >
                            <BusinessTypeIcon name={opt.icon} size={24} />
                            <span>{tx(opt.label)}</span>
                        </button>
                    ))}
                </div>
                {btSaving && <p className="text-xs text-brand-text mt-2">{tx("שומר...")}</p>}
            </div>

            {/* The field's words, which the owner can change for their business */}
            <BusinessWords reloadKey={btSaving ? "" : currentBt} />

            {/* Profile toggle + public link */}
            <div className="bg-white rounded-card border border-line shadow-raised p-6">
                <div className="flex items-center justify-between mb-4">
                    <div>
                        <h3 className="text-lg font-bold text-ink">{tx("פרופיל ציבורי ב-Marketplace")}</h3>
                        <p className="text-sm text-ink-muted mt-0.5">{tx("לקוחות יגלו את העסק שלך בחיפוש")}</p>
                    </div>
                    <Switch checked={!!settings.marketplace_visible} onChange={v => handleChange("marketplace_visible", v)} onColor="bg-brand" label={tx("פרופיל ציבורי ב-BizFind")} />
                </div>
                {settings.marketplace_visible && slug && (
                    <div className="flex gap-2 items-center p-3 bg-brand-soft rounded-control border border-brand/25 mb-4">
                        <span className="text-sm text-brand-text font-mono flex-1">/profile/{slug}</span>
                        <a href={`/profile/${slug}`} target="_blank" className="text-xs px-3 py-1.5 bg-brand text-on-brand rounded-control font-semibold hover:bg-brand transition-colors">{tx("פתח ↗")}</a>
                        <a href="/explore" target="_blank" className="text-xs px-3 py-1.5 bg-surface-muted text-ink rounded-control font-semibold hover:bg-line transition-colors">Explore</a>
                    </div>
                )}

                {/* Cover photo */}
                <div className="mb-4">
                    <label className="block text-sm font-semibold text-ink mb-2">{tx("תמונת כיסוי")}</label>
                    {settings.marketplace_cover_url && (
                        <div className="relative mb-2 rounded-control overflow-hidden h-32 bg-surface-muted">
                            <img src={settings.marketplace_cover_url.startsWith("/") ? `${API_BASE}${settings.marketplace_cover_url}` : settings.marketplace_cover_url} alt="cover" className="w-full h-full object-cover" />
                        </div>
                    )}
                    <label className="flex items-center gap-2 cursor-pointer px-4 py-2.5 border-2 border-dashed border-line-strong rounded-control hover:border-brand-text transition-colors w-fit">
                        <span className="text-sm text-ink-muted">{coverUploading ? tx("מעלה...") : tx("העלה תמונת כיסוי")}</span>
                        <input type="file" accept="image/*" className="hidden" onChange={uploadCover} disabled={coverUploading} />
                    </label>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                    {[
                        { key: "marketplace_city", label: tx("עיר"), placeholder: tx("תל אביב") },
                        { key: "marketplace_phone", label: tx("טלפון לתצוגה ציבורית"), placeholder: "050-0000000" },
                    ].map(f => (
                        <div key={f.key}>
                            <label className="block text-sm font-semibold text-ink mb-1">{f.label}</label>
                            <input
                                type="text"
                                value={(settings as any)[f.key] || ""}
                                onChange={e => handleChange(f.key, e.target.value)}
                                placeholder={f.placeholder}
                                className="w-full bg-white border border-line rounded-control px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-text"
                            />
                        </div>
                    ))}
                    <div className="md:col-span-2">
                        <label className="block text-sm font-semibold text-ink mb-1">{tx("תיאור קצר (מוצג בפרופיל)")}</label>
                        <textarea
                            rows={3}
                            value={settings.marketplace_description || ""}
                            onChange={e => handleChange("marketplace_description", e.target.value)}
                            placeholder={tx("ספר על העסק, הסגנון והחוויה שאתה מציע...")}
                            className="w-full bg-white border border-line rounded-control px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-text resize-none"
                        />
                    </div>
                    <div className="md:col-span-2">
                        <label className="block text-sm font-semibold text-ink mb-1">{tx("שעות פעילות")}</label>
                        <input
                            type="text"
                            value={settings.marketplace_hours || ""}
                            onChange={e => handleChange("marketplace_hours", e.target.value)}
                            placeholder={tx("א׳-ה׳ 10:00-20:00, ו׳ 10:00-14:00")}
                            className="w-full bg-white border border-line rounded-control px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-text"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-ink mb-1">{tx("WhatsApp לתצוגה")}</label>
                        <input
                            type="text"
                            value={settings.marketplace_whatsapp || ""}
                            onChange={e => handleChange("marketplace_whatsapp", e.target.value)}
                            placeholder="050-0000000"
                            className="w-full bg-white border border-line rounded-control px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-text"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-ink mb-1">{tx("WhatsApp להתראות")}</label>
                        <input
                            type="text"
                            value={(settings as any).notification_phone || ""}
                            onChange={e => handleChange("notification_phone" as any, e.target.value)}
                            placeholder={tx("050-0000000 (מקבל התראה על הזמנות)")}
                            className="w-full bg-white border border-line rounded-control px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-text"
                        />
                    </div>
                </div>

                {/* Social Links */}
                <div className="mt-5">
                    <h4 className="text-sm font-bold text-ink mb-3">{tx("רשתות חברתיות")}</h4>
                    <div className="grid md:grid-cols-2 gap-3">
                        {[
                            { key: "marketplace_instagram", label: "Instagram", placeholder: "https://instagram.com/yourstudio" },
                            { key: "marketplace_facebook",  label: "Facebook",  placeholder: "https://facebook.com/yourstudio" },
                            { key: "marketplace_tiktok",    label: "TikTok",    placeholder: "https://tiktok.com/@yourstudio" },
                            { key: "marketplace_youtube",   label: "▶️ YouTube",   placeholder: "https://youtube.com/@yourstudio" },
                            { key: "marketplace_website",   label: tx("אתר אינטרנט"), placeholder: "https://yourstudio.com" },
                        ].map(f => (
                            <div key={f.key}>
                                <label className="block text-xs font-semibold text-ink-muted mb-1">{f.label}</label>
                                <input
                                    type="url"
                                    value={(settings as any)[f.key] || ""}
                                    onChange={e => handleChange(f.key as any, e.target.value)}
                                    placeholder={f.placeholder}
                                    dir="ltr"
                                    className="w-full bg-white border border-line rounded-control px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-text font-mono"
                                />
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Gallery */}
            <div className="bg-white rounded-card border border-line shadow-raised p-6">
                <div className="flex items-center justify-between mb-4">
                    <div>
                        <h3 className="text-lg font-bold text-ink">{tx("גלריית תמונות")}</h3>
                        <p className="text-sm text-ink-muted">{tx("עד 20 תמונות — מוצגות בפרופיל הציבורי")}</p>
                    </div>
                    <label className={`flex items-center gap-1.5 px-4 py-2 rounded-control text-sm font-semibold cursor-pointer transition-colors ${gallery.length >= 20 ? "bg-surface-muted text-ink-subtle cursor-not-allowed" : "bg-brand text-on-brand hover:bg-brand"}`}>
                        {uploading ? tx("מעלה...") : tx("הוסף תמונה")}
                        <input type="file" accept="image/*" className="hidden" onChange={uploadGalleryPhoto} disabled={uploading || gallery.length >= 20} />
                    </label>
                </div>
                {galleryLoading ? (
                    <div className="text-center py-8 text-ink-subtle">{tx("טוען גלריה...")}</div>
                ) : gallery.length === 0 ? (
                    <div className="text-center py-12 border-2 border-dashed border-line rounded-control">
                        <ImageIcon className="mb-2 mx-auto text-ink-subtle shrink-0 h-10 w-10" aria-hidden />
                        <p className="text-ink-subtle text-sm">{tx("אין תמונות עדיין — העלה את הראשונה")}</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                        {gallery.map(photo => (
                            <div key={photo.id} className="relative group aspect-square rounded-control overflow-hidden bg-surface-muted">
                                <img
                                    src={photo.url.startsWith("/") ? `${API_BASE}${photo.url}` : photo.url}
                                    alt=""
                                    className="w-full h-full object-cover"
                                />
                                <button
                                    type="button"
                                    onClick={() => deleteGalleryPhoto(photo.id)}
                                    className="absolute top-1 start-1 w-6 h-6 bg-danger text-white rounded-full text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                                >
                                    ×
                                </button>
                            </div>
                        ))}
                    </div>
                )}
                <p className="text-xs text-ink-subtle mt-3">{gallery.length}{tx("/20 תמונות")}</p>
            </div>

            {/* Pending reviews */}
            <div className="bg-white rounded-card border border-line shadow-raised p-6">
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-ink">{tx("⭐ ביקורות לטיפול")}</h3>
                    <button type="button" onClick={() => { setReviewsLoaded(false); loadReviews(); }} className="text-xs text-ink-subtle hover:text-ink transition-colors">{tx("↻ רענן")}</button>
                </div>
                {reviewsLoading ? (
                    <div className="text-center py-8 text-ink-subtle">{tx("טוען...")}</div>
                ) : pendingReviews.length === 0 ? (
                    <div className="text-center py-8 text-ink-subtle">
                        <CircleCheck className="mb-2 mx-auto text-ink-subtle shrink-0 h-8 w-8" aria-hidden />
                        <div className="text-sm">{tx("אין ביקורות לטיפול")}</div>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {pendingReviews.map(r => (
                            <div key={r.id} className={`flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4 p-4 border rounded-control ${r.is_approved ? "bg-danger-soft border-danger/25" : "bg-warning-soft border-warning/25"}`}>
                                <div className="flex-1 min-w-0">
                                    {r.is_approved && (
                                        <div className="flex items-center gap-1.5 text-xs font-semibold text-danger mb-1.5">
                                            <Flag className="w-3.5 h-3.5" aria-hidden />
                                            {r.reports === 1 ? tx("לקוח דיווח על הביקורת") : tx("{0} לקוחות דיווחו על הביקורת", { 0: r.reports })}{r.reasons.length > 0 && ` · ${r.reasons.join(", ")}`}
                                        </div>
                                    )}
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className="font-semibold text-ink text-sm">{r.client_name}</span>
                                        <span className="text-warning">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span>
                                        <span className="text-xs text-ink-subtle">{new Date(r.created_at).toLocaleDateString(intl())}</span>
                                    </div>
                                    {r.comment && <p className="text-sm text-ink-muted">{r.comment}</p>}
                                </div>
                                <div className="flex gap-2 shrink-0">
                                    {r.is_approved
                                        ? <button type="button" onClick={() => keepReview(r.id)} className="text-xs px-3 py-1.5 bg-white border border-line text-ink rounded-control font-semibold hover:bg-surface-muted transition-colors">{tx("השארה")}</button>
                                        : <button type="button" onClick={() => approveReview(r.id)} className="text-xs px-3 py-1.5 bg-success text-white rounded-control font-semibold hover:bg-success/90 transition-colors">{tx("אשר")}</button>}
                                    <button type="button" onClick={() => deleteReview(r.id)} className="text-xs px-3 py-1.5 bg-danger-soft text-danger rounded-control font-semibold hover:bg-danger/15 transition-colors">{tx("מחק")}</button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

export default function AutomationSettingsPage() {
    const plan = usePlan();             // the club's and the gift card's settings follow the business's plan
    const [settings, setSettings] = useState<Settings | null>(null);
    // the business's page is in the platform's colors and fonts (the superadmin's) — the preview shows those, not the
    // business's own old ones, which no page uses any more (2026-10-18)
    const platformTheme = usePlatformTheme();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [msg, setMsg] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<"branding" | "policy" | "finance" | "integrations" | "public" | "account">("branding");
    // "החשבון שלי": the PIN's state, and its window when changing it
    const [hasPin, setHasPin] = useState(false);
    const [pinMode, setPinMode] = useState<"set" | "change" | null>(null);
    useEffect(() => {
        apiFetch<{ has_pin: boolean }>("/api/security/pin/status").then(s => setHasPin(s.has_pin)).catch(() => {});
    }, []);

    useEffect(() => {
        const tab = new URLSearchParams(window.location.search).get("tab");
        if (tab === "branding" || tab === "policy" || tab === "finance" || tab === "integrations" || tab === "public" || tab === "account") {
            setActiveTab(tab);
        }
    }, []);

    // Per-device only — whether the "enable self-booking" nudge banner on
    // the calendar was dismissed. Not a studio setting, just a local
    // preference re-exposed here so dismissing it isn't a one-way trip.
    const [showBookingBannerPref, setShowBookingBannerPref] = useState(true);
    useEffect(() => {
        try { setShowBookingBannerPref(localStorage.getItem(HIDE_BOOKING_BANNER_KEY) !== "1"); } catch {}
    }, []);
    const toggleBookingBannerPref = (show: boolean) => {
        setShowBookingBannerPref(show);
        try {
            if (show) localStorage.removeItem(HIDE_BOOKING_BANNER_KEY);
            else localStorage.setItem(HIDE_BOOKING_BANNER_KEY, "1");
        } catch {}
    };

    const [voucherPreviewLoading, setVoucherPreviewLoading] = useState(false);
    const [voucherPreviewImage, setVoucherPreviewImage] = useState<string | null>(null);
    const [voucherPreviewErr, setVoucherPreviewErr] = useState<string | null>(null);

    const [aiPrompt, setAiPrompt] = useState("");
    const [isAiLoading, setIsAiLoading] = useState(false);
    const [retroLoading, setRetroLoading] = useState(false);
    const [retroResult, setRetroResult] = useState<{ processed: number; failed: number; clients: { id: string; name: string }[] } | null>(null);
    const [birthdaySweepLoading, setBirthdaySweepLoading] = useState(false);
    const [birthdaySweepResult, setBirthdaySweepResult] = useState<{ ok: boolean; messages_enqueued: number } | null>(null);

    // 2FA state
    const [totpEnabled, setTotpEnabled] = useState(false);
    const [totpSetupUri, setTotpSetupUri] = useState<string | null>(null);
    const [totpSetupSecret, setTotpSetupSecret] = useState<string | null>(null);
    const [totpQr, setTotpQr] = useState<string | null>(null);
    const [totpCode, setTotpCode] = useState("");
    const [totpMsg, setTotpMsg] = useState<string | null>(null);
    const [totpLoading, setTotpLoading] = useState(false);

    // My account state — email (read-only) + phone, which nothing else in
    // the product ever asked an owner to fill in, but the WhatsApp
    // password-recovery option needs it to have anything to match against.
    const [myEmail, setMyEmail] = useState("");
    const [myPhone, setMyPhone] = useState("");
    const [myPhoneSaving, setMyPhoneSaving] = useState(false);
    const [myPhoneMsg, setMyPhoneMsg] = useState<string | null>(null);

    useEffect(() => {
        apiFetch<{ totp_enabled: boolean; email: string; phone: string | null }>("/api/auth/me")
            .then(me => {
                setTotpEnabled(me.totp_enabled);
                setMyEmail(me.email);
                setMyPhone(me.phone || "");
            })
            .catch(() => {});
    }, []);

    const saveMyPhone = async () => {
        setMyPhoneSaving(true);
        setMyPhoneMsg(null);
        try {
            await apiFetch("/api/auth/me/phone", {
                method: "PATCH",
                body: JSON.stringify({ phone: myPhone.trim() }),
            });
            setMyPhoneMsg(tx("✓ נשמר"));
        } catch (e: unknown) {
            setMyPhoneMsg((e as Error)?.message || tx("שגיאה בשמירה"));
        } finally {
            setMyPhoneSaving(false);
        }
    };

    useEffect(() => {
        apiFetch<Settings>("/api/studio/automation", { method: "GET" })
            .then((data) => {
                setSettings({
                    ...data,
                    aftercare_message: data.aftercare_message ?? "",   // the server returns the field's own default — no tattoo text hardcoded here
                    aftercare_delay_minutes: data.aftercare_delay_minutes ?? 30,
                    points_per_done_appointment: data.points_per_done_appointment ?? 0,
                    points_on_signup: data.points_on_signup ?? 50,
                    points_percent_per_payment: data.points_percent_per_payment ?? 5,
                    vat_percent: data.vat_percent ?? 17,
                    income_tax_percent: data.income_tax_percent ?? 10,
                    social_security_percent: data.social_security_percent ?? 5,
                    birthday_benefit_percent: data.birthday_benefit_percent ?? 10,
                    birthday_automation_enabled: data.birthday_automation_enabled ?? true,
                    block_shabbat_messages: data.block_shabbat_messages ?? false,
                    gift_card_bonus_enabled: data.gift_card_bonus_enabled ?? false,
                    gift_card_bonus_threshold_cents: data.gift_card_bonus_threshold_cents ?? 50000,
                    gift_card_bonus_percent: data.gift_card_bonus_percent ?? 10,
                    gift_card_min_amount_cents: data.gift_card_min_amount_cents ?? 100,
                    gift_card_max_amount_cents: data.gift_card_max_amount_cents ?? 0,
                    gift_voucher_theme: data.gift_voucher_theme ?? "platform",
                    gift_card_validity_months: data.gift_card_validity_months ?? 12,
                    optout_page_message: data.optout_page_message ?? "",
                    points_celebration_enabled: data.points_celebration_enabled ?? true,
                    show_service_icons: data.show_service_icons ?? true,
                    points_celebration_threshold_cents: data.points_celebration_threshold_cents ?? 30000,
                    birthday_wa_template: data.birthday_wa_template ?? "",
                    birthday_email_template: data.birthday_email_template ?? "",
                    theme_primary_color: data.theme_primary_color ?? "#000000",
                    theme_secondary_color: data.theme_secondary_color ?? "#ffffff",
                    landing_page_active_template: data.landing_page_active_template ?? 1,
                    landing_page_title: data.landing_page_title ?? "",
                    landing_page_description: data.landing_page_description ?? "",
                    landing_page_title_font: data.landing_page_title_font ?? "Heebo",
                    landing_page_desc_font: data.landing_page_desc_font ?? "Assistant",
                    landing_page_bg_image: data.landing_page_bg_image ?? null,
                    landing_page_image_1: data.landing_page_image_1 ?? null,
                    landing_page_image_2: data.landing_page_image_2 ?? null,
                    landing_page_image_3: data.landing_page_image_3 ?? null,
                    ai_generations_count: data.ai_generations_count ?? 0,
                    ai_generations_reset_date: data.ai_generations_reset_date ?? null,
                    calendar_start_hour: data.calendar_start_hour ?? "08:00",
                    calendar_end_hour: data.calendar_end_hour ?? "23:00",
                    work_days: data.work_days ?? DEFAULT_WORK_DAYS,
                    self_booking_enabled: data.self_booking_enabled ?? false,
                    self_booking_slot_minutes: data.self_booking_slot_minutes ?? 60,
                    marketplace_visible: data.marketplace_visible ?? false,
                    marketplace_city: data.marketplace_city ?? "",
                    marketplace_description: data.marketplace_description ?? "",
                    marketplace_cover_url: data.marketplace_cover_url ?? "",
                    marketplace_phone: data.marketplace_phone ?? "",
                    marketplace_instagram: data.marketplace_instagram ?? "",
                    marketplace_facebook: data.marketplace_facebook ?? "",
                    marketplace_tiktok: data.marketplace_tiktok ?? "",
                    marketplace_youtube: data.marketplace_youtube ?? "",
                    marketplace_website: data.marketplace_website ?? "",
                    marketplace_whatsapp: data.marketplace_whatsapp ?? "",
                    marketplace_hours: data.marketplace_hours ?? "",
                    notification_phone: data.notification_phone ?? "",
                    cancellation_free_days: data.cancellation_free_days ?? 7,
                    deposit_lock_days: data.deposit_lock_days ?? 7,
                    deposit_fixed_amount_ils: data.deposit_fixed_amount_ils ?? 0,
                    deposit_min_duration_minutes: data.deposit_min_duration_minutes ?? null,
                    studio_address: data.studio_address ?? "",
                    studio_map_link: data.studio_map_link ?? "",
                    studio_portfolio_link: data.studio_portfolio_link ?? "",
                    bank_name: data.bank_name ?? "",
                    bank_branch: data.bank_branch ?? "",
                    bank_account: data.bank_account ?? "",
                    // The message texts are not filled in here: an empty text means the system's own message (edited on
                    // the message templates screen) — filling them in saved them as if the owner had written them.
                });
            })
            .catch((e) => setErr(e?.message || tx("שגיאה בטעינת ההגדרות")))
            .finally(() => setLoading(false));
    }, []);

    // the monthly-goal card links here (#work-days); the section exists only once the settings have loaded
    useEffect(() => {
        if (!loading && window.location.hash === "#work-days") {
            document.getElementById("work-days")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
    }, [loading]);

    const handleChange = (field: keyof Settings, val: any) => {
        if (!settings) return;
        setSettings({ ...settings, [field]: val });
    };

    const [logoPreview, setLogoPreview] = useState<string | null>(null);
    const [logoDragging, setLogoDragging] = useState(false);
    const [logoUploading, setLogoUploading] = useState(false);

    const uploadLogoFile = async (file: File) => {
        // Show instant local preview
        const reader = new FileReader();
        reader.onload = e => setLogoPreview(e.target?.result as string);
        reader.readAsDataURL(file);

        const formData = new FormData();
        formData.append("file", file);
        setLogoUploading(true);
        setErr(null);
        try {
            const res = await apiFetch<{ filename: string }>("/api/studio/upload/logo", {
                method: "POST",
                body: formData,
            });
            if (settings) {
                setSettings({ ...settings, logo_filename: res.filename });
                setMsg(tx("לוגו הועלה בהצלחה!"));
                setTimeout(() => setMsg(null), 3000);
            }
        } catch (e: unknown) {
            setErr((e as { message?: string })?.message || tx("שגיאה בהעלאת לוגו"));
            setLogoPreview(null);
        } finally {
            setLogoUploading(false);
        }
    };

    const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files || e.target.files.length === 0) return;
        await uploadLogoFile(e.target.files[0]);
    };

    const handleLogoDrop = async (e: React.DragEvent) => {
        e.preventDefault();
        setLogoDragging(false);
        const file = e.dataTransfer.files[0];
        if (file && file.type.startsWith("image/")) await uploadLogoFile(file);
    };

    const handleGenericUpload = async (e: React.ChangeEvent<HTMLInputElement>, fieldName: keyof Settings) => {
        if (!e.target.files || e.target.files.length === 0) return;
        const file = e.target.files[0];

        const formData = new FormData();
        formData.append("file", file);

        setSaving(true);
        setErr(null);
        try {
            const res = await apiFetch<{ filename: string }>("/api/studio/upload/image", {
                method: "POST",
                body: formData,
            });
            if (settings) {
                setSettings({ ...settings, [fieldName]: res.filename });
                setMsg(tx("תמונה הועלתה בהצלחה!"));
                setTimeout(() => setMsg(null), 3000);
            }
        } catch (e: any) {
            setErr(e?.message || tx("שגיאה בהעלאת תמונה"));
        } finally {
            setSaving(false);
        }
    };

    const handleSave = async () => {
        if (!settings) return;
        setErr(null);
        setMsg(null);
        setSaving(true);
        try {
            const res = await apiFetch<Settings>("/api/studio/automation", {
                method: "PATCH",
                body: JSON.stringify(settings),
            });
            setSettings(res);
            setMsg(tx("ההגדרות נשמרו בהצלחה!"));
            refreshTerms();   // the services' icons on / off — every open screen follows

            // Trigger Confetti
            confetti({
                particleCount: 150,
                spread: 70,
                origin: { y: 0.6 },
                colors: [platformTheme.primary, platformTheme.secondary, '#fbbf24', '#ec4899', '#3b82f6']
            });

            setTimeout(() => setMsg(null), 3500);
        } catch (e: any) {
            setErr(e?.message || tx("שגיאה בשמירת הגדרות"));
        } finally {
            setSaving(false);
        }
    };


    const handleAIGenerate = async () => {
        if (!aiPrompt.trim()) {
            setErr(tx("נא להזין תיאור עבור סגנון העסק לפני הפעלת ה-AI."));
            return;
        }

        if (settings && settings.ai_generations_count >= 3) {
            setErr(tx("הגעת למכסת ה-AI החודשית שלך (3 בחודש). נסה שוב בחודש הבא."));
            return;
        }

        setIsAiLoading(true);
        setErr(null);
        try {
            const res = await apiFetch<any>("/api/studio/automation/ai-generate", { // eslint-disable-line @typescript-eslint/no-explicit-any
                method: "POST",
                body: JSON.stringify({ description: aiPrompt })
            });

            if (settings) {
                setSettings({
                    ...settings,
                    theme_primary_color: res.theme_primary_color,
                    theme_secondary_color: res.theme_secondary_color,
                    landing_page_title: res.landing_page_title,
                    landing_page_description: res.landing_page_description,
                    ai_generations_count: settings.ai_generations_count + 1
                });
                setMsg(tx("העיצוב המותאם יוצר והוחל בהצלחה! באפשרותך לשמור כעת."));
                setTimeout(() => setMsg(null), 3000);
            }
        } catch (e: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
            setErr(e?.message || tx("שגיאה בייצור העיצוב ה-AI. נסה שוב."));
        } finally {
            setIsAiLoading(false);
        }
    };


    const handleBirthdaySweep = async () => {
        const month = new Date().getMonth() + 2 > 12 ? 1 : new Date().getMonth() + 2;
        if (!confirm(tx("שלח עכשיו הודעות יומולדת לכל חברי המועדון עם יומולדת בחודש {0}?", { 0: month }))) return;
        setBirthdaySweepLoading(true);
        setBirthdaySweepResult(null);
        try {
            const res = await apiFetch<{ ok: boolean; messages_enqueued: number }>("/api/studio/automation/birthday-sweep", { method: "POST" });
            setBirthdaySweepResult(res);
        } catch (e: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
            setErr(e?.message || tx("שגיאה בשליחת הודעות יומולדת"));
        } finally {
            setBirthdaySweepLoading(false);
        }
    };

    const handlePreviewVoucher = async (theme: string) => {
        setVoucherPreviewLoading(true);
        setVoucherPreviewErr(null);
        try {
            const res = await apiFetch<{ image_b64: string }>(`/api/gift-cards/preview-voucher?theme=${theme}`);
            setVoucherPreviewImage(`data:image/png;base64,${res.image_b64}`);
        } catch (e: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
            setVoucherPreviewErr(e?.message || tx("שגיאה בהצגת תצוגה מקדימה"));
        } finally {
            setVoucherPreviewLoading(false);
        }
    };

    const handleRetroactiveWelcome = async () => {
        if (!confirm(tx("שלח הודעת ברוכים הבאים לכל חברי המועדון שלא קיבלו הודעה עד עכשיו?"))) return;
        setRetroLoading(true);
        setRetroResult(null);
        try {
            const res = await apiFetch<{ processed: number; failed: number; clients: { id: string; name: string }[] }>("/api/studio/automation/retroactive-welcome", { method: "POST" });
            setRetroResult(res);
        } catch (e: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
            setErr(e?.message || tx("שגיאה בשליחת הודעות רטרואקטיביות"));
        } finally {
            setRetroLoading(false);
        }
    };

    if (loading) {
        return (
            <RequireAuth>
                <AppShell title={tx("הגדרות מערכת")}>
                    <div className="flex h-[60dvh] items-center justify-center">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-ink-subtle"></div>
                    </div>
                </AppShell>
            </RequireAuth>
        );
    }

    if (!settings) {
        return (
            <RequireAuth>
                <AppShell title={tx("הגדרות מערכת")}>
                    <div className="p-8 text-center text-danger bg-danger-soft rounded-card border border-danger/25 mt-10 max-w-lg mx-auto">
                        <h2 className="text-xl font-bold mb-2">{tx("אופס!")}</h2>
                        <p>{err || tx("לא נמצאו הגדרות במערכת")}</p>
                    </div>
                </AppShell>
            </RequireAuth>
        );
    }

    const tabs = [
        { id: "branding", label: tx("זהות ומיתוג"), icon: Palette },
        { id: "policy", label: tx("מדיניות ואוטומציה"), icon: SlidersHorizontal },
        { id: "finance", label: tx("פיננסים ותשלומים"), icon: Wallet },
        { id: "integrations", label: tx("חיבורים"), icon: Plug },
        { id: "public", label: tx("נוכחות ציבורית"), icon: Globe },
        { id: "account", label: tx("החשבון שלי"), icon: UserRound },
    ] as const;

    return (
        <RequireAuth>
            <AppShell title={tx("הגדרות מערכת מתקדמות")}>

                {/* Prominent Success Popup */}
                {msg && (
                    <div className="fixed top-20 left-1/2 transform -translate-x-1/2 z-50 animate-in fade-in zoom-in duration-300">
                        <div className="bg-success text-white px-8 py-4 rounded-card shadow-overlay font-bold flex items-center gap-3 border-4 border-success">
                            <CircleCheck className="shrink-0 h-6 w-6" aria-hidden />
                            {msg}
                        </div>
                    </div>
                )}

                <div className="max-w-5xl mx-auto pb-6">

                    {/* Header describing the section */}
                    <div className="mb-8">
                        <h1 className="text-3xl font-bold text-ink tracking-tight">{tx("הגדרות העסק")}</h1>
                        <p className="text-ink-muted mt-2 text-lg">{tx("ניהול מראה המערכת, דפי נחיתה, חוקי מועדון לקוחות וחיבורים חיצוניים.")}</p>
                    </div>

                    {/* Navigation Tabs */}
                    <div role="tablist" aria-label={tx("אזורי ההגדרות")} className="flex overflow-x-auto gap-1.5 bg-line/50 p-1.5 rounded-control mb-8 -mx-1 [scrollbar-width:none]">
                        {tabs.map((tab) => (
                            <button
                                key={tab.id}
                                role="tab"
                                aria-selected={activeTab === tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`shrink-0 whitespace-nowrap flex items-center gap-2 px-4 md:px-6 py-2.5 md:py-3 rounded-control font-semibold transition-all duration-300 text-sm md:text-base ${activeTab === tab.id
                                    ? "bg-white text-ink shadow-raised ring-1 ring-ink-subtle/5"
                                    : "text-ink-muted hover:text-ink hover:bg-line"
                                    }`}
                            >
                                <tab.icon className="w-4 h-4 shrink-0" aria-hidden />
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {/* Content area */}
                    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">

                        {/* 1. BRANDING TAB */}
                        {activeTab === "branding" && (
                            <div className="space-y-8">
                            <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-10 overflow-hidden relative">
                                <div className="absolute top-0 start-0 w-32 h-32 bg-brand/10 rounded-ee-full -z-10"></div>
                                <h3 className="text-2xl font-bold text-ink mb-6">{tx("עיצוב ומיתוג")}</h3>
                                <div className="grid md:grid-cols-2 gap-8">
                                    <div className="md:col-span-2">
                                        <label className="block text-sm font-semibold text-ink mb-4">{tx("לוגו העסק")}</label>
                                        <div className="flex flex-col sm:flex-row items-center gap-8">

                                            {/* Circle preview */}
                                            <div className="relative shrink-0 group"
                                                onDragOver={e => { e.preventDefault(); setLogoDragging(true); }}
                                                onDragLeave={() => setLogoDragging(false)}
                                                onDrop={handleLogoDrop}>
                                                <div className={`w-36 h-36 rounded-full border-4 overflow-hidden flex items-center justify-center transition-all ${logoDragging ? "border-brand-text scale-105" : "border-line"} ${logoUploading ? "opacity-60" : ""} bg-surface-muted shadow-lg`}>
                                                    {logoPreview || settings.logo_filename ? (
                                                        // eslint-disable-next-line @next/next/no-img-element
                                                        <img
                                                            src={logoPreview || logoSrc(settings.logo_filename) || ""}
                                                            alt={tx("לוגו")}
                                                            className="w-full h-full object-cover"
                                                            onError={e => { (e.target as HTMLImageElement).style.display = "none"; }}
                                                        />
                                                    ) : (
                                                        <div className="text-center text-ink-subtle px-2">
                                                            <Building2 className="mb-1 mx-auto text-ink-subtle shrink-0 h-8 w-8" aria-hidden />
                                                            <div className="text-xs">{tx("גרור לכאן")}</div>
                                                        </div>
                                                    )}
                                                    {logoUploading && (
                                                        <div className="absolute inset-0 flex items-center justify-center bg-white/70 rounded-full">
                                                            <div className="w-8 h-8 rounded-full border-4 border-line border-t-brand-text animate-spin" />
                                                        </div>
                                                    )}
                                                </div>
                                                {logoDragging && (
                                                    <div className="absolute inset-0 rounded-full border-4 border-brand-text border-dashed bg-brand-soft/50 flex items-center justify-center">
                                                        <span className="text-brand-text text-sm font-bold">{tx("שחרר כאן")}</span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Upload controls */}
                                            <div className="flex-1 space-y-3 text-start">
                                                <p className="text-sm font-semibold text-ink">{tx("הלוגו של העסק שלך")}</p>
                                                <p className="text-xs text-ink-muted leading-relaxed">{tx("הלוגו מופיע בדפי הנחיתה, בממשק הכניסה ובהודעות ללקוחות. מומלץ תמונה מרובעת (PNG/JPG) ברזולוציה 400×400 לפחות.")}</p>

                                                <label data-tour="logo-upload" className="cursor-pointer flex items-center justify-center gap-2 w-full py-3 rounded-control border-2 border-dashed border-line-strong hover:border-brand-text hover:bg-brand-soft text-ink-muted hover:text-brand-text font-medium text-sm transition-all">
                                                    <Upload className="shrink-0 h-5 w-5" aria-hidden />
                                                    <span>{settings.logo_filename ? tx("החלף תמונה") : tx("בחר תמונה")}</span>
                                                    <input type="file" className="hidden" accept="image/*" onChange={handleLogoUpload} />
                                                </label>

                                                {settings.logo_filename && (
                                                    <button
                                                        onClick={() => { setSettings({ ...settings, logo_filename: null }); setLogoPreview(null); }}
                                                        className="w-full py-2 text-xs text-danger hover:text-danger hover:bg-danger-soft rounded-control transition-colors border border-danger/25">
                                                        {tx("הסר לוגו")}
                                                    </button>
                                                )}

                                                <p className="text-[11px] text-ink-subtle">{tx("ניתן גם לגרור קובץ ישירות לעיגול")}</p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* The services' icons — the system picks each one by itself (lib/serviceIcons); here they can be hidden
                                for the whole business, every service keeping its own choice (the owner, 2026-12-18) */}
                            <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-8">
                                <div className="flex items-start justify-between gap-4">
                                    <div className="flex items-start gap-3 min-w-0">
                                        <span className="grid size-11 shrink-0 place-items-center rounded-control bg-brand-soft text-brand-text">
                                            <Shapes className="size-5" aria-hidden />
                                        </span>
                                        <div className="min-w-0">
                                            <h3 className="text-lg font-bold text-ink">{tx("הצגת אייקונים ליד שירותים")}</h3>
                                            <p className="mt-1 text-sm text-ink-muted leading-relaxed">{tx("המערכת בוחרת לכל שירות אייקון מתאים לבד, לפי השם והקטגוריה. כיבוי מסתיר את האייקונים בכל המערכת — הבחירות של כל שירות נשמרות.")}</p>
                                        </div>
                                    </div>
                                    <Switch checked={settings.show_service_icons !== false} onChange={v => handleChange("show_service_icons", v)} onColor="bg-brand" label={tx("הצגת אייקונים ליד שירותים")} />
                                </div>
                            </div>

                            {/* Studio Info — moved from policy tab */}
                            <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-10 relative overflow-hidden">
                                <div className="absolute top-0 start-0 w-32 h-32 bg-warning/10 rounded-ee-full -z-10"></div>
                                <h3 className="text-2xl font-bold text-ink mb-2">{tx("פרטי העסק")}</h3>
                                <p className="text-ink-muted text-sm mb-8">{tx("פרטים אלו ישולבו אוטומטית בהודעות ללקוחות (כתובת, מפה, תיק עבודות).")}</p>
                                <div className="space-y-5">
                                    <div>
                                        <label className="block text-sm font-semibold text-ink mb-1">{tx("כתובת העסק")}</label>
                                        <input data-tour="business-address" type="text" value={settings.studio_address || ""} onChange={e => handleChange("studio_address", e.target.value)}
                                            placeholder={tx("לדוג׳: רחוב הרצל 12, תל אביב")}
                                            className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-warning text-sm" />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-ink mb-1">{tx("קישור למפה (Waze / Google Maps)")}</label>
                                        <input type="url" dir="ltr" value={settings.studio_map_link || ""} onChange={e => handleChange("studio_map_link", e.target.value)}
                                            placeholder="https://waze.com/ul?..."
                                            className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-warning text-sm" />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-ink mb-1">{tx("קישור לתיק עבודות (Instagram / אתר)")}</label>
                                        <input type="url" dir="ltr" value={settings.studio_portfolio_link || ""} onChange={e => handleChange("studio_portfolio_link", e.target.value)}
                                            placeholder="https://instagram.com/..."
                                            className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-warning text-sm" />
                                    </div>
                                </div>
                            </div>

                            {/* Calendar Hours — moved from automation tab */}
                            <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-10 relative overflow-hidden">
                                <div className="absolute top-0 start-0 w-32 h-32 bg-brand/10 rounded-ee-full -z-10"></div>
                                <h3 className="text-2xl font-bold text-ink mb-2">{tx("שעות פעילות העסק ביומן")}</h3>
                                <p className="text-ink-muted text-sm mb-6">{tx("טווח השעות שיוצג ביומן התורים כדי לשמור על תצוגה נקייה.")}</p>
                                <div id="work-days" className="mb-6 scroll-mt-24">
                                    <span className="block text-sm font-semibold text-ink mb-1">{tx("ימי עבודה")}</span>
                                    <p className="text-ink-muted text-xs mb-3">{tx("יעד ההכנסה החודשי סופר רק את הימים שתסמן — למשל \"ימים שנותרו\" ו\"נדרש ביום\".")}</p>
                                    <div className="flex flex-wrap gap-2">
                                        {WORK_DAY_LABELS.map((label, day) => {
                                            const days = settings.work_days ?? DEFAULT_WORK_DAYS;
                                            const on = days.includes(day);
                                            const isLast = on && days.length === 1;
                                            return (
                                                <button key={day} type="button" aria-pressed={on} disabled={isLast}
                                                    title={isLast ? tx("צריך לפחות יום עבודה אחד") : undefined}
                                                    onClick={() => handleChange("work_days", on ? days.filter(d => d !== day) : [...days, day].sort((a, b) => a - b))}
                                                    className={`px-4 py-2 rounded-control text-sm font-semibold border transition-colors ${on
                                                        ? "bg-brand border-brand-text text-on-brand"
                                                        : "bg-white border-line text-ink-muted hover:border-brand/25"} ${isLast ? "cursor-not-allowed" : ""}`}>
                                                    {label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                                    <div className="flex items-center gap-3">
                                        <span className="text-sm font-semibold text-ink">{tx("שעת פתיחה:")}</span>
                                        <PickerBox type="time" label={tx("שעת פתיחה:")} value={settings.calendar_start_hour || "08:00"} onChange={v => handleChange("calendar_start_hour", v)} className="w-32 text-center bg-white border border-line rounded-control px-4 py-2 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text" />
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <span className="text-sm font-semibold text-ink">{tx("שעת סגירה:")}</span>
                                        <PickerBox type="time" label={tx("שעת סגירה:")} value={settings.calendar_end_hour || "23:00"} onChange={v => handleChange("calendar_end_hour", v)} className="w-32 text-center bg-white border border-line rounded-control px-4 py-2 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text" />
                                    </div>
                                </div>
                            </div>

                            </div>
                        )}

                        {/* 2. PUBLIC PRESENCE TAB (landing + marketplace) */}
                        {activeTab === "public" && (
                            <div className="space-y-6">

                            {/* Unique Link Banner */}
                            {settings.studio_slug && (() => {
                                const link = `${typeof window !== "undefined" ? window.location.origin : ""}/s/${settings.studio_slug}`;
                                return (
                                    <div className="bg-brand-soft border border-brand/25 rounded-card p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-bold text-brand-text mb-1">{tx("הקישור הייחודי שלך לדף הנחיתה")}</p>
                                            <p className="text-xs text-brand-text mb-2">{tx("שלח את הקישור הזה ללקוחות שלך — הם יגיעו לדף ההצטרפות למועדון")}</p>
                                            <div className="flex items-center bg-white rounded-control border border-brand/25 px-3 py-2">
                                                <code className="flex-1 text-xs font-mono text-ink break-all" dir="ltr">{link}</code>
                                            </div>
                                        </div>
                                        <div className="flex gap-2 flex-shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => { navigator.clipboard.writeText(link); setMsg(tx("הקישור הועתק!")); setTimeout(() => setMsg(null), 2000); }}
                                                className="bg-brand hover:bg-brand-hover text-on-brand px-4 py-2.5 rounded-control font-bold text-sm transition-all whitespace-nowrap"
                                            >
                                                {tx("העתק קישור")}
                                            </button>
                                            <a href={link} target="_blank" rel="noopener noreferrer" className="bg-white border border-brand/25 hover:bg-brand-soft text-brand-text px-4 py-2.5 rounded-control font-bold text-sm transition-all whitespace-nowrap">
                                                {tx("תצוגה מקדימה")}
                                            </a>
                                        </div>
                                    </div>
                                );
                            })()}

                            <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-10 relative overflow-hidden">
                                <div className="absolute top-0 end-0 w-32 h-32 bg-brand/10 rounded-es-full -z-10"></div>

                                <div className="grid lg:grid-cols-2 gap-10">
                                    {/* Left Side: Settings Form */}
                                    <div className="flex flex-col gap-8">
                                        <div>
                                            <h3 className="text-2xl font-bold text-ink mb-2">{tx("עיצוב דף הנחיתה")}</h3>
                                            <p className="text-ink-muted">{tx("איך יראה דף ההרשמה שהלקוחות שלך רואים כשהם מצטרפים למועדון?")}</p>
                                        </div>

                                        {/* AI Generator Box - MOVED TO TOP */}
                                        <div className="p-6 bg-brand-soft rounded-card border border-brand/25">
                                            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                                <div className="flex items-center gap-2">
                                                    <Sparkles className="shrink-0 h-5 w-5" aria-hidden />
                                                    <h4 className="font-bold text-brand-text whitespace-nowrap">{tx("מחולל עיצוב ב-AI")}</h4>
                                                </div>
                                                <div className={`text-xs font-bold px-2.5 py-1 rounded-full ${settings.ai_generations_count >= 3 ? 'bg-danger-soft text-danger' : 'bg-brand-soft-strong text-brand-text'}`}>
                                                    {tx("נסיונות החודש:")} {Math.max(0, 3 - settings.ai_generations_count)}{tx("/3 נותרו")}
                                                </div>
                                            </div>
                                            <p className="text-sm text-brand-text/80 mb-4">{tx("תאר/י את האווירה של העסק שלך וניתן לבינה מלאכותית לעצב ולכתוב לך את דף הנחיתה המושלם!")}</p>

                                            <div className="flex flex-col sm:flex-row gap-3">
                                                <input
                                                    type="text"
                                                    value={aiPrompt}
                                                    onChange={(e) => setAiPrompt(e.target.value)}
                                                    placeholder={tx("לדוגמה: אווירה נעימה, שירות אישי ו-10 שנות ניסיון...")}
                                                    className="flex-1 bg-white border border-brand/25 rounded-control px-4 py-2.5 outline-none focus:ring-2 focus:ring-brand-text text-sm disabled:opacity-50"
                                                    disabled={isAiLoading || settings.ai_generations_count >= 3}
                                                />
                                                <button
                                                    onClick={(e) => { e.preventDefault(); handleAIGenerate(); }}
                                                    disabled={isAiLoading || settings.ai_generations_count >= 3}
                                                    className="bg-brand hover:bg-brand-hover text-on-brand font-bold px-6 py-2.5 rounded-control transition-all disabled:opacity-50 flex justify-center items-center gap-2 whitespace-nowrap shadow-md"
                                                >
                                                    {isAiLoading ? (
                                                        <>
                                                            <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin"></div>
                                                            {tx("מייצר...")}
                                                        </>
                                                    ) : (
                                                        tx("צור עיצוב")
                                                    )}
                                                </button>
                                            </div>
                                        </div>

                                        <div>
                                            <label className="block text-sm font-semibold text-ink mb-4">{tx("תבנית דף הנחיתה")}</label>
                                            <div className="grid gap-3">
                                                {[
                                                    { id: 1, name: tx("תבנית קלאסית"), desc: tx("כרטיס הרשמה ממורכז ומרשים.") },
                                                    { id: 2, name: tx("מסך מפוצל"), desc: tx("מודרני ויוקרתי, הלוגו והצבע הראשי בצד ימין.") },
                                                    { id: 3, name: tx("מינימליסטית"), desc: tx("נקי ורך, בסגנון מגזין אופנה (Vogue).") }
                                                ].map(t => (
                                                    <label
                                                        key={t.id}
                                                        className={`relative cursor-pointer flex flex-col p-4 rounded-control border-2 transition-all duration-300 ${settings.landing_page_active_template === t.id
                                                            ? 'border-brand-text bg-brand-soft/50 shadow-md transform -translate-y-0.5'
                                                            : 'border-line hover:border-brand/25 hover:bg-surface-muted opacity-80'
                                                            }`}
                                                    >
                                                        <input
                                                            type="radio"
                                                            name="template"
                                                            value={t.id}
                                                            checked={settings.landing_page_active_template === t.id}
                                                            onChange={() => handleChange("landing_page_active_template", t.id)}
                                                            className="sr-only"
                                                        />
                                                        <div className="font-bold text-ink text-sm mb-1">{t.name}</div>
                                                        <div className="text-xs text-ink-muted leading-relaxed">{t.desc}</div>

                                                        {settings.landing_page_active_template === t.id && (
                                                            <div className="absolute top-4 end-4 w-4 h-4 bg-brand rounded-full flex items-center justify-center">
                                                                <div className="w-1.5 h-1.5 bg-white rounded-full"></div>
                                                            </div>
                                                        )}
                                                    </label>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="space-y-4 pt-4 border-t border-line">
                                            <div className="grid grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <label className="block text-sm font-semibold text-ink">{tx("פונט לכותרת")}</label>
                                                    <select
                                                        value={settings.landing_page_title_font}
                                                        onChange={e => handleChange("landing_page_title_font", e.target.value)}
                                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-brand-text transition-all text-sm"
                                                    >
                                                        <option value="Heebo">Heebo</option>
                                                        <option value="Assistant">Assistant</option>
                                                        <option value="Rubik">Rubik</option>
                                                        <option value="M PLUS Rounded 1c">M PLUS Rounded 1c</option>
                                                        <option value="Varela Round">Varela Round</option>
                                                    </select>
                                                </div>
                                                <div className="space-y-2">
                                                    <label className="block text-sm font-semibold text-ink">{tx("פונט לתיאור")}</label>
                                                    <select
                                                        value={settings.landing_page_desc_font}
                                                        onChange={e => handleChange("landing_page_desc_font", e.target.value)}
                                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-brand-text transition-all text-sm"
                                                    >
                                                        <option value="Heebo">Heebo</option>
                                                        <option value="Assistant">Assistant</option>
                                                        <option value="Rubik">Rubik</option>
                                                        <option value="M PLUS Rounded 1c">M PLUS Rounded 1c</option>
                                                        <option value="Varela Round">Varela Round</option>
                                                    </select>
                                                </div>
                                            </div>

                                            <div className="space-y-2">
                                                <label className="block text-sm font-semibold text-ink">{tx("תמונת רקע לדף (אופציונלי)")}</label>
                                                {settings.landing_page_bg_image ? (
                                                    <div className="flex items-center gap-4">
                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                        <img src={`${process.env.NEXT_PUBLIC_API_BASE || ""}/uploads/${settings.landing_page_bg_image}`} alt="BG" className="h-16 w-16 object-cover rounded-control border border-line" />
                                                        <button onClick={() => handleChange("landing_page_bg_image", null)} className="text-danger text-sm font-bold hover:underline">{tx("הסר תמונה")}</button>
                                                    </div>
                                                ) : (
                                                    <label className="cursor-pointer inline-flex items-center justify-center px-6 py-2 bg-surface-muted hover:bg-line text-ink font-medium rounded-control transition-colors border border-line-strong w-full">
                                                        <span>{tx("העלה תמונת רקע")}</span>
                                                        <input type="file" className="hidden" accept="image/*" onChange={(e) => handleGenericUpload(e, "landing_page_bg_image")} />
                                                    </label>
                                                )}
                                            </div>

                                            <div className="space-y-2">
                                                <label className="block text-sm font-semibold text-ink">{tx("כותרת עמוד ההרשמה")}</label>
                                                <input
                                                    type="text"
                                                    placeholder={tx("למשל: הצטרפו למועדון הלקוחות האקסקלוסיבי שלנו!")}
                                                    value={settings.landing_page_title || ""}
                                                    onChange={e => handleChange("landing_page_title", e.target.value)}
                                                    className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-brand-text focus:bg-white transition-all text-sm"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <label className="block text-sm font-semibold text-ink">{tx("תיאור ופרטי המבצע")}</label>
                                                <textarea
                                                    placeholder={tx("למשל: הירשמו עכשיו וקבלו 50 נקודות מתנה לפגישה הראשונה...")}
                                                    rows={3}
                                                    value={settings.landing_page_description || ""}
                                                    onChange={e => handleChange("landing_page_description", e.target.value)}
                                                    className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-brand-text focus:bg-white transition-all resize-y text-sm"
                                                />
                                            </div>

                                            <div className="space-y-2 pt-4">
                                                <label className="block text-sm font-semibold text-ink">{tx("גלריית תמונות (עד 3 - יוצג כסליידר אוטומטי)")}</label>
                                                <div className="grid grid-cols-3 gap-2">
                                                    {[1, 2, 3].map(num => {
                                                        const key = `landing_page_image_${num}` as keyof Settings;
                                                        const val = settings[key] as string | null;
                                                        return (
                                                            <div key={num} className="border border-line rounded-control h-24 flex items-center justify-center relative overflow-hidden bg-surface-muted">
                                                                {val ? (
                                                                    <>
                                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                        <img src={`${process.env.NEXT_PUBLIC_API_BASE || ""}/uploads/${val}`} alt={`img-${num}`} className="w-full h-full object-cover" />
                                                                        <button onClick={() => handleChange(key, null)} className="absolute top-1 start-1 bg-danger text-white rounded-full w-5 h-5 flex items-center justify-center text-xs shadow-md pb-0.5">&times;</button>
                                                                    </>
                                                                ) : (
                                                                    <label className="cursor-pointer flex flex-col items-center justify-center w-full h-full hover:bg-line/70 transition-colors">
                                                                        <span className="text-xl text-ink-subtle">+</span>
                                                                        <input type="file" className="hidden" accept="image/*" onChange={(e) => handleGenericUpload(e, key)} />
                                                                    </label>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                                <p className="text-xs text-ink-subtle mt-1">{tx("העלה את העבודות הטובות ביותר שלך כדי להרשים את הלקוחות בעמוד ההרשמה.")}</p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Right Side: Live Preview Browser Window */}
                                    <div className="bg-surface-muted/50 p-6 rounded-dialog border border-line flex flex-col h-[750px] sticky top-10">
                                        <div className="flex items-center justify-between mb-4">
                                            <h4 className="font-bold text-ink flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-brand animate-pulse"></span>{tx("תצוגה מקדימה")}</h4>
                                            <span className="text-xs font-mono text-ink-subtle bg-white px-2 py-1 rounded shadow-raised">Preview</span>
                                        </div>

                                        <div className="mb-4 bg-white border border-line rounded-control p-3 flex flex-col gap-2">
                                            <label className="text-xs font-bold text-ink-muted uppercase tracking-widest">{tx("לינק הצטרפות אישי")}</label>
                                            <div className="flex items-center gap-2">
                                                <input readOnly value={settings.studio_slug ? `${typeof window !== "undefined" ? window.location.origin : ""}/s/${settings.studio_slug}` : tx("לא הוגדר קישור לעסק")} className="flex-1 bg-surface-muted text-ink-muted font-mono text-sm px-3 py-2 rounded-control border border-line outline-none" dir="ltr" />
                                                <button onClick={() => { const link = `${typeof window !== "undefined" ? window.location.origin : ""}/s/${settings.studio_slug}`; navigator.clipboard.writeText(link); setMsg(tx("הקישור הועתק!")); setTimeout(() => setMsg(null), 2000); }} className="px-3 py-2 bg-brand-soft text-brand-text hover:bg-brand-soft-strong font-bold rounded-control text-sm transition-colors ring-1 ring-brand/25">{tx("העתק")}</button>
                                            </div>
                                        </div>

                                        {/* Browser frame container */}
                                        <div className="flex-1 w-full relative bg-white rounded-card shadow-overlay overflow-hidden border border-line flex flex-col">
                                            {/* Browser Header bar */}
                                            <div className="h-10 bg-surface-muted border-b border-line flex items-center px-4 gap-2">
                                                <div className="flex gap-1.5">
                                                    <div className="w-3 h-3 rounded-full bg-danger"></div>
                                                    <div className="w-3 h-3 rounded-full bg-warning"></div>
                                                    <div className="w-3 h-3 rounded-full bg-success"></div>
                                                </div>
                                                <div className="flex-1 flex justify-center">
                                                    <div className="bg-white/60 text-ink-subtle text-[10px] font-mono py-1 px-8 rounded-full border border-line">{settings.studio_slug ? `biz-control.com/s/${settings.studio_slug}` : tx("slug לא מוגדר")}</div>
                                                </div>
                                            </div>

                                            {/* The actual preview Component */}
                                            <div className="flex-1 overflow-x-hidden overflow-y-auto relative bg-white scrollbar-thin">
                                                <div className="absolute inset-0 origin-top w-[140%] h-[140%] scale-[0.714]">
                                                    <LandingPageTemplate
                                                        themePrimary={platformTheme.primary}
                                                        themeSecondary={platformTheme.secondary}
                                                        logoUrl={logoSrc(settings.logo_filename)}
                                                        title={settings.landing_page_title || ""}
                                                        description={settings.landing_page_description || ""}
                                                        templateId={settings.landing_page_active_template}
                                                        bgImage={settings.landing_page_bg_image ? `${process.env.NEXT_PUBLIC_API_BASE || ""}/uploads/${settings.landing_page_bg_image}` : null}
                                                        titleFont={platformTheme.heading_font}
                                                        descFont={platformTheme.body_font}
                                                        galleryImages={[
                                                            settings.landing_page_image_1 ? `${process.env.NEXT_PUBLIC_API_BASE || ""}/uploads/${settings.landing_page_image_1}` : null,
                                                            settings.landing_page_image_2 ? `${process.env.NEXT_PUBLIC_API_BASE || ""}/uploads/${settings.landing_page_image_2}` : null,
                                                            settings.landing_page_image_3 ? `${process.env.NEXT_PUBLIC_API_BASE || ""}/uploads/${settings.landing_page_image_3}` : null,
                                                        ]}
                                                        isLive={false}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            {/* Marketplace section inside public tab */}
                            <MarketplaceTab settings={settings} handleChange={handleChange} apiFetch={apiFetch} />
                            </div>
                        )}


                        {/* 3. POLICY + AUTOMATION TAB */}
                        {activeTab === "policy" && (
                            <div className="space-y-8">
                                {/* Bank Details */}
                                <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-10 relative overflow-hidden">
                                    <div className="absolute top-0 start-0 w-32 h-32 bg-brand/10 rounded-ee-full -z-10"></div>
                                    <h3 className="text-2xl font-bold text-ink mb-2">{tx("פרטי העברה בנקאית")}</h3>
                                    <p className="text-ink-muted text-sm mb-8">{tx("פרטים אלו ישולבו אוטומטית בהודעת בקשת המקדמה דרך המשתנה ")}<code className="bg-surface-muted px-1 rounded text-xs">{"{bank_details}"}</code></p>
                                    <div className="grid md:grid-cols-3 gap-5">
                                        <div>
                                            <label className="block text-sm font-semibold text-ink mb-1">{tx("שם הבנק")}</label>
                                            <input type="text" value={settings.bank_name || ""} onChange={e => handleChange("bank_name", e.target.value)}
                                                placeholder={tx("לדוג׳: בנק הפועלים")}
                                                className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-brand-text text-sm" />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-semibold text-ink mb-1">{tx("מספר סניף")}</label>
                                            <input type="text" dir="ltr" value={settings.bank_branch || ""} onChange={e => handleChange("bank_branch", e.target.value)}
                                                placeholder="612"
                                                className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-brand-text text-sm" />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-semibold text-ink mb-1">{tx("מספר חשבון")}</label>
                                            <input type="text" dir="ltr" value={settings.bank_account || ""} onChange={e => handleChange("bank_account", e.target.value)}
                                                placeholder="123456"
                                                className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-brand-text text-sm" />
                                        </div>
                                    </div>
                                    {(settings.bank_name || settings.bank_branch || settings.bank_account) && (
                                        <div className="mt-4 bg-surface-muted border border-line rounded-control px-4 py-3 text-sm text-ink-muted" dir="ltr">
                                            <span className="font-semibold text-ink">{tx("תצוגה מקדימה: ")}</span>
                                            {settings.bank_name}{tx(" | סניף ")}{settings.bank_branch}{tx(" | חשבון ")}{settings.bank_account}
                                        </div>
                                    )}
                                </div>

                                {/* The deposit's amount — on each service, the one place for it (the owner, 2026-10-24: "one place"; the
                                    fixed amount and the minimum length that were here are gone) */}
                                <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-10">
                                    <h3 className="text-2xl font-bold text-ink mb-2">{tx("סכום המקדמה")}</h3>
                                    <p className="text-ink-muted text-sm mb-4">{tx("סכום המקדמה נקבע בכל שירות — וכך הוא מתמלא ביומן ובקביעת תור אונליין. אפשר לשנות אותו לתור מסוים ביומן.")}</p>
                                    <a href="/services" className="inline-flex items-center gap-2 rounded-control bg-success px-4 py-2.5 text-sm font-bold text-white hover:bg-success/90">{tx("לשירותים")}</a>
                                </div>

                                {/* Cancellation Policy — merged from branding tab */}
                                <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-10 relative overflow-hidden">
                                    <div className="absolute top-0 start-0 w-32 h-32 bg-danger/10 rounded-ee-full -z-10"></div>
                                    <h3 className="text-2xl font-bold text-ink mb-2">{tx("מדיניות ביטולים ומקדמה")}</h3>
                                    <p className="text-ink-muted text-sm mb-8">{tx("הגדרות אלו ישולבו אוטומטית בהודעת אישור המקדמה.")}</p>
                                    <div className="grid md:grid-cols-2 gap-8">
                                        <div className="bg-success-soft p-6 rounded-card border border-success/25">
                                            <label className="block text-base font-bold text-ink mb-2">{tx("ביטול חינם עד כמה ימים לפני?")}</label>
                                            <p className="text-sm text-ink-muted mb-4">{tx("לקוח יקבל החזר מקדמה מלא אם יבטל לפחות X ימים לפני התור.")}</p>
                                            <div className="flex items-center gap-3">
                                                <input type="number" min="0" max="60"
                                                    value={settings.cancellation_free_days ?? ""}
                                                    placeholder="7"
                                                    onChange={e => handleChange("cancellation_free_days", e.target.value === "" ? 0 : parseInt(e.target.value) || 0)}
                                                    className="w-24 text-center bg-white border border-success/25 rounded-control px-4 py-3 font-bold text-xl outline-none focus:ring-2 focus:ring-success" />
                                                <span className="text-ink-muted font-medium">{tx("ימים לפני")}</span>
                                            </div>
                                        </div>
                                        <div className="bg-danger-soft p-6 rounded-card border border-danger/25">
                                            <label className="block text-base font-bold text-ink mb-2">{tx("נעילת שינוי תור עד כמה ימים לפני?")}</label>
                                            <p className="text-sm text-ink-muted mb-4">{tx("לאחר תשלום מקדמה, הלקוח לא יוכל לשנות את התור X ימים לפניו.")}</p>
                                            <div className="flex items-center gap-3">
                                                <input type="number" min="0" max="60"
                                                    value={settings.deposit_lock_days ?? ""}
                                                    placeholder="7"
                                                    onChange={e => handleChange("deposit_lock_days", e.target.value === "" ? 0 : parseInt(e.target.value) || 0)}
                                                    className="w-24 text-center bg-white border border-danger/25 rounded-control px-4 py-3 font-bold text-xl outline-none focus:ring-2 focus:ring-danger" />
                                                <span className="text-ink-muted font-medium">{tx("ימים לפני")}</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="mt-6 bg-warning-soft border border-warning/25 rounded-control p-4 text-sm text-warning">
                                        <span className="font-bold">{tx("תצוגה מקדימה של מדיניות הביטולים: ")}</span>
                                        {tx("ביטול עד")} {settings.cancellation_free_days ?? 7}{tx(" ימים לפני — החזר מלא של המקדמה. פחות מ-")}{settings.cancellation_free_days ?? 7}{tx(" ימים — ללא החזר. שינוי תור אפשרי עד ")}{settings.deposit_lock_days ?? 7} {tx("ימים לפני בלבד.")}
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 4. AUTOMATION RULES — merged into policy tab */}
                        {activeTab === "policy" && (
                            <div className="space-y-6">
                                {/* Quick link to message templates */}
                                <Link href="/message-templates" className="flex items-center justify-between gap-4 bg-brand-soft border border-brand/25 rounded-card p-5 hover:bg-brand-soft-strong transition-colors group">
                                    <div className="flex items-center gap-4">
                                        <Mail className="text-ink-subtle shrink-0 h-8 w-8" aria-hidden />
                                        <div>
                                            <p className="font-bold text-ink text-base">{tx("תבניות הודעות")}</p>
                                            <p className="text-sm text-ink-muted">{tx("ערוך את טקסט ההודעות: אישור תור, תזכורות, Aftercare, ברוכים הבאים ועוד")}</p>
                                        </div>
                                    </div>
                                    <span className="text-brand-text text-xl group-hover:translate-x-[-4px] transition-transform">←</span>
                                </Link>

                                <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-10 relative overflow-hidden">
                                    <div className="absolute top-0 start-0 w-32 h-32 bg-brand/10 rounded-ee-full -z-10"></div>
                                    <h3 className="text-2xl font-bold text-ink mb-6">{tx("חוקי מועדון ואוטומציה")}</h3>

                                    {/* Shabbat block toggle */}
                                    <div className="flex items-center justify-between gap-4 bg-surface-muted border border-line rounded-card px-6 py-5 mb-6">
                                        <div>
                                            <p className="text-base font-bold text-ink">{tx("חסום שליחת הודעות בשבת")}</p>
                                            <p className="text-sm text-ink-muted mt-0.5">
                                                {tx("הודעות WhatsApp, מייל ותפוצות לא יישלחו בשבת — יישלחו אוטומטית ביום ראשון.")}
                                            </p>
                                        </div>
                                        <Switch checked={!!settings.block_shabbat_messages} onChange={v => handleChange("block_shabbat_messages", v)} onColor="bg-brand" title={tx("חסום שליחה בשבת")} />
                                    </div>

                                    {/* Opt-out landing page wording */}
                                    <div className="bg-surface-muted border border-line rounded-card px-6 py-5 mb-6">
                                        <p className="text-base font-bold text-ink mb-1">{tx("נוסח דף הסרה מהודעות")}</p>
                                        <p className="text-sm text-ink-muted mb-4">
                                            {tx("הטקסט שהלקוח רואה בדף הציבורי אחרי שהוא לוחץ על קישור הסרה (בתפוצות ובהזמנה למועדון). הלוגו ושם העסק שלך מוצגים שם אוטומטית.")}
                                        </p>
                                        <textarea
                                            value={settings.optout_page_message ?? ""}
                                            onChange={e => handleChange("optout_page_message", e.target.value)}
                                            rows={2}
                                            placeholder={tx("לחיצה על הכפתור תסיר אותך מקבלת הודעות שיווקיות מ-{studio_name}.")}
                                            className="w-full bg-white border border-line rounded-control px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-line-strong resize-none"
                                        />
                                        <p className="text-xs text-ink-subtle mt-1.5">
                                            {tx("אפשר להשתמש ב-")}<span className="font-mono">{"{studio_name}"}</span> {tx("— יוחלף אוטומטית בשם העסק שלך.")}
                                        </p>
                                    </div>

                                    {/* Points redemption celebration card — the club's */}
                                    {plan.has("customer_club") && (
                                    <div className="bg-warning-soft border border-warning/25 rounded-card px-6 py-5 mb-6">
                                        <div className="flex items-center justify-between gap-4 mb-3">
                                            <div>
                                                <p className="text-base font-bold text-ink">{tx("כרטיס חגיגה למימוש נקודות גדול")}</p>
                                                <p className="text-sm text-ink-muted mt-0.5">
                                                    {tx("מעל סכום מסוים שהלקוח מממש בנקודות/קאשבק, נשלח אליו כרטיס חגיגי עם קונפטי (״חסכת ₪X היום!״) — משתף בסטורי ומזמין חברים למועדון.")}
                                                </p>
                                            </div>
                                            <Switch checked={!!settings.points_celebration_enabled} onChange={v => handleChange("points_celebration_enabled", v)} onColor="bg-warning" title={tx("הפעל כרטיס חגיגה")} />
                                        </div>
                                        {settings.points_celebration_enabled && (
                                            <div className="flex items-center gap-3 mt-4">
                                                <span className="text-ink-muted font-medium text-sm">{tx("מעל מימוש של")}</span>
                                                <div className="flex items-center gap-1">
                                                    <span className="text-ink-muted">₪</span>
                                                    <input
                                                        type="number"
                                                        value={settings.points_celebration_threshold_cents ? settings.points_celebration_threshold_cents / 100 : ""}
                                                        placeholder="300"
                                                        onChange={e => handleChange("points_celebration_threshold_cents", e.target.value === "" ? 0 : Math.round((parseFloat(e.target.value) || 0) * 100))}
                                                        className="w-24 text-center bg-white border border-warning/25 rounded-control px-4 py-3 font-semibold text-lg outline-none focus:ring-2 focus:ring-warning"
                                                        min="0"
                                                    />
                                                </div>
                                                <span className="text-warning font-bold text-sm">{tx("בתשלום אחד")}</span>
                                            </div>
                                        )}
                                    </div>
                                    )}

                                    <div className="grid md:grid-cols-2 gap-8">
                                        <div className="bg-surface-muted p-6 rounded-card border border-line">
<div className="flex items-center justify-between gap-3 mb-2">
                                                <label className="block text-base font-bold text-ink">{tx("הודעת Aftercare וביקורת")}</label>
                                                <Switch checked={settings.aftercare_enabled !== false} onChange={v => handleChange("aftercare_enabled", v)} onColor="bg-brand" label={tx("הודעת Aftercare וביקורת")} />
                                            </div>
                                            {settings.aftercare_enabled === false ? (
                                                <p className="text-sm text-ink-muted">{tx("כבויה — לא נשלחת ללקוח הודעה עם הוראות טיפול ובקשת ביקורת אחרי התור.")}</p>
                                            ) : (<>
                                            <p className="text-sm text-ink-muted mb-4">{tx("כמה דקות לאחר סיום התור תישלח ללקוח ההודעה והבקשה לביקורת?")}</p>
                                            <div className="flex items-center gap-3">
                                                <input
                                                    type="number"
                                                    value={settings.aftercare_delay_minutes || ""}
                                                    placeholder="0"
                                                    onChange={e => handleChange("aftercare_delay_minutes", e.target.value === "" ? 0 : parseInt(e.target.value) || 0)}
                                                    className="w-24 text-center bg-white border border-line rounded-control px-4 py-3 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text"
                                                />
                                                <span className="text-ink-muted font-medium">{tx("דקות")}</span>
                                            </div>
                                            </>)}
                                        </div>

                                        <PlanLock module="customer_club" feature={tx("מועדון לקוחות: מתנת הצטרפות, קאשבק ויום הולדת")} compact><>
                                        <div className="bg-surface-muted p-6 rounded-card border border-line">
<div className="flex items-center justify-between gap-3 mb-2">
                                                <label className="block text-base font-bold text-ink">{tx("מתנת הצטרפות למועדון")}</label>
                                                <Switch checked={settings.club_join_gift_enabled !== false} onChange={v => handleChange("club_join_gift_enabled", v)} onColor="bg-brand" label={tx("מתנת הצטרפות למועדון")} />
                                            </div>
                                            {settings.club_join_gift_enabled === false ? (
                                                <p className="text-sm text-ink-muted">{tx("כבויה — מצטרפים חדשים לא מקבלים נקודות, וההזמנה למועדון לא מבטיחה נקודות.")}</p>
                                            ) : (<>
                                            <p className="text-sm text-ink-muted mb-4">{tx("כמה נקודות יקבל לקוח חדש ברגע שיירשם דרך דף הנחיתה?")}</p>
                                            <div className="flex items-center gap-3">
                                                <input
                                                    type="number"
                                                    value={settings.points_on_signup || ""}
                                                    placeholder="0"
                                                    onChange={e => handleChange("points_on_signup", e.target.value === "" ? 0 : parseInt(e.target.value) || 0)}
                                                    className="w-24 text-center bg-white border border-line rounded-control px-4 py-3 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text"
                                                />
                                                <span className="text-ink-muted font-medium">{tx("נקודות")}</span>
                                            </div>
                                            </>)}
                                        </div>

                                        <div className="bg-surface-muted p-6 rounded-card border border-line">
<div className="flex items-center justify-between gap-3 mb-2">
                                                <label className="block text-base font-bold text-ink">{tx("קאשבק מתשלום")}</label>
                                                <Switch checked={settings.cashback_enabled !== false} onChange={v => handleChange("cashback_enabled", v)} onColor="bg-brand" label={tx("קאשבק מתשלום")} />
                                            </div>
                                            {settings.cashback_enabled === false ? (
                                                <p className="text-sm text-ink-muted">{tx("כבוי — לא נצברות נקודות על תשלום: תור, קופה, מנוי או שיעור.")}</p>
                                            ) : (<>
                                            <p className="text-sm text-ink-muted mb-4">{tx("כמה אחוזים מהתשלום חוזרים ללקוח כנקודות (Cashback)?")}</p>
                                            <div className="flex items-center gap-3">
                                                <input
                                                    type="number"
                                                    value={settings.points_percent_per_payment || ""}
                                                    placeholder="0"
                                                    onChange={e => handleChange("points_percent_per_payment", e.target.value === "" ? 0 : parseInt(e.target.value) || 0)}
                                                    className="w-24 text-center bg-white border border-line rounded-control px-4 py-3 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text"
                                                    min="0" max="100"
                                                />
                                                <span className="text-ink-muted font-medium">{tx("אחוזים (%)")}</span>
                                            </div>
                                            </>)}
                                        </div>

                                        <div className="bg-brand-soft p-6 rounded-card border border-brand/25">
<div className="flex items-center justify-between gap-3 mb-2">
                                                <label className="block text-base font-bold text-ink">{tx("הטבת יום הולדת")}</label>
                                                <Switch checked={settings.birthday_automation_enabled !== false} onChange={v => handleChange("birthday_automation_enabled", v)} onColor="bg-brand" label={tx("הטבת יום הולדת")} />
                                            </div>
                                            {settings.birthday_automation_enabled === false ? (
                                                <p className="text-sm text-ink-muted">{tx("כבויה — לא נשלחת הודעת יום הולדת ולא קופון, גם לא בשליחה ידנית.")}</p>
                                            ) : (<>
                                            <p className="text-sm text-ink-muted mb-4">{tx("איזו הנחה יקבל לקוח בחודש של יום ההולדת שלו?")}</p>
                                            <div className="flex items-center gap-3">
                                                <input
                                                    type="number"
                                                    value={settings.birthday_benefit_percent || ""}
                                                    placeholder="10"
                                                    onChange={e => handleChange("birthday_benefit_percent", e.target.value === "" ? 0 : parseInt(e.target.value) || 0)}
                                                    className="w-24 text-center bg-white border border-brand/25 rounded-control px-4 py-3 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text"
                                                    min="1" max="100"
                                                />
                                                <span className="text-brand-text font-medium font-bold">{tx("אחוז הנחה (%)")}</span>
                                            </div>
                                            </>)}
                                        </div>
                                        </></PlanLock>

                                        <PlanLock module="gift_cards" feature={tx("גיפט קארד: סכומים, בונוס ועיצוב השובר")} compact><>
                                        <div className="bg-brand-soft p-6 rounded-card border border-brand/25 md:col-span-2">
<div className="flex items-center justify-between gap-3 mb-2">
                                                <label className="block text-base font-bold text-ink">{tx("מכירת גיפט קארד")}</label>
                                                <Switch checked={settings.gift_card_sales_enabled !== false} onChange={v => handleChange("gift_card_sales_enabled", v)} onColor="bg-brand" label={tx("מכירת גיפט קארד")} />
                                            </div>
                                            {settings.gift_card_sales_enabled === false ? (
                                                <p className="text-sm text-ink-muted">{tx("כבויה — דף הרכישה סגור ואי אפשר למכור כרטיס חדש, גם לא מהמערכת. כרטיסים שכבר נמכרו ממשיכים לעבוד.")}</p>
                                            ) : (<>
                                            <p className="text-sm text-ink-muted mb-4">
                                                {tx("הסכום המינימלי והמקסימלי שלקוח יכול לבחור בדף הרכישה הציבורי. השאר את המקסימום ריק לאין הגבלה.")}
                                            </p>
                                            <div className="flex flex-wrap items-center gap-6">
                                                <div className="flex items-center gap-3">
                                                    <span className="text-ink-muted font-medium text-sm">{tx("מינימום")}</span>
                                                    <div className="flex items-center gap-1">
                                                        <span className="text-ink-muted">₪</span>
                                                        <input
                                                            type="number"
                                                            value={settings.gift_card_min_amount_cents ? settings.gift_card_min_amount_cents / 100 : ""}
                                                            placeholder="1"
                                                            onChange={e => handleChange("gift_card_min_amount_cents", e.target.value === "" ? 0 : Math.round((parseFloat(e.target.value) || 0) * 100))}
                                                            className="w-24 text-center bg-white border border-brand/25 rounded-control px-4 py-3 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text"
                                                            min="0"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <span className="text-ink-muted font-medium text-sm">{tx("מקסימום")}</span>
                                                    <div className="flex items-center gap-1">
                                                        <span className="text-ink-muted">₪</span>
                                                        <input
                                                            type="number"
                                                            value={settings.gift_card_max_amount_cents ? settings.gift_card_max_amount_cents / 100 : ""}
                                                            placeholder={tx("ללא הגבלה")}
                                                            onChange={e => handleChange("gift_card_max_amount_cents", e.target.value === "" ? 0 : Math.round((parseFloat(e.target.value) || 0) * 100))}
                                                            className="w-32 placeholder:text-sm placeholder:font-normal text-center bg-white border border-brand/25 rounded-control px-4 py-3 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text"
                                                            min="0"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-3">
                                                    <span className="text-ink-muted font-medium text-sm">{tx("תוקף הכרטיס")}</span>
                                                    <div className="flex items-center gap-1">
                                                        <input
                                                            type="number"
                                                            value={settings.gift_card_validity_months || ""}
                                                            placeholder="12"
                                                            onChange={e => handleChange("gift_card_validity_months", e.target.value === "" ? 12 : parseInt(e.target.value) || 12)}
                                                            className="w-20 text-center bg-white border border-brand/25 rounded-control px-4 py-3 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text"
                                                            min="1" max="60"
                                                        />
                                                        <span className="text-ink-muted">{tx("חודשים")}</span>
                                                    </div>
                                                </div>
                                            </div>
                                            </>)}
                                        </div>

                                        {settings.gift_card_sales_enabled !== false && (<>

                                        <div className="bg-brand-soft p-6 rounded-card border border-brand/25 md:col-span-2">
                                            <div className="flex items-center justify-between gap-4 mb-3">
                                                <div>
                                                    <label className="block text-base font-bold text-ink">{tx("בונוס לרכישת גיפט קארד")}</label>
                                                    <p className="text-sm text-ink-muted mt-0.5">
                                                        {tx("מעל סכום מסוים, הכרטיס שיוצא ללקוח יהיה שווה יותר ממה ששילם — למשל \"מעל ₪500, מקבלים 10% בונוס\".")}
                                                    </p>
                                                </div>
                                                <Switch checked={!!settings.gift_card_bonus_enabled} onChange={v => handleChange("gift_card_bonus_enabled", v)} onColor="bg-brand" title={tx("הפעל בונוס לגיפט קארד")} />
                                            </div>
                                            {settings.gift_card_bonus_enabled && (
                                                <div className="flex flex-wrap items-center gap-6 mt-4">
                                                    <div className="flex items-center gap-3">
                                                        <span className="text-ink-muted font-medium text-sm">{tx("מעל סכום של")}</span>
                                                        <div className="flex items-center gap-1">
                                                            <span className="text-ink-muted">₪</span>
                                                            <input
                                                                type="number"
                                                                value={settings.gift_card_bonus_threshold_cents ? settings.gift_card_bonus_threshold_cents / 100 : ""}
                                                                placeholder="500"
                                                                onChange={e => handleChange("gift_card_bonus_threshold_cents", e.target.value === "" ? 0 : Math.round((parseFloat(e.target.value) || 0) * 100))}
                                                                className="w-24 text-center bg-white border border-brand/25 rounded-control px-4 py-3 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text"
                                                                min="0"
                                                            />
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-3">
                                                        <span className="text-ink-muted font-medium text-sm">{tx("הלקוח מקבל")}</span>
                                                        <input
                                                            type="number"
                                                            value={settings.gift_card_bonus_percent || ""}
                                                            placeholder="10"
                                                            onChange={e => handleChange("gift_card_bonus_percent", e.target.value === "" ? 0 : parseInt(e.target.value) || 0)}
                                                            className="w-20 text-center bg-white border border-brand/25 rounded-control px-4 py-3 font-semibold text-lg outline-none focus:ring-2 focus:ring-brand-text"
                                                            min="0" max="100"
                                                        />
                                                        <span className="text-brand-text font-bold text-sm">{tx("% בונוס לערך הכרטיס")}</span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        <div className="bg-brand-soft p-6 rounded-card border border-brand/25 md:col-span-2">
<div className="flex items-center justify-between gap-3 mb-2">
                                                <label className="block text-base font-bold text-ink">{tx("שובר מעוצב לכרטיס המתנה")}</label>
                                                <Switch checked={settings.gift_voucher_design_enabled !== false} onChange={v => handleChange("gift_voucher_design_enabled", v)} onColor="bg-brand" label={tx("שובר מעוצב לכרטיס המתנה")} />
                                            </div>
                                            {settings.gift_voucher_design_enabled === false ? (
                                                <p className="text-sm text-ink-muted">{tx("כבוי — הלקוח מקבל את הגיפט קארד כהודעה עם הקוד והקישור, בלי תמונת שובר.")}</p>
                                            ) : (<>
                                            <p className="text-sm text-ink-muted mb-4">
                                                {tx("העיצוב שהלקוח יקבל בוואטסאפ ובמייל אחרי שהתשלום אושר — כולל הלוגו שלך.")}
                                            </p>
                                            <div className="flex flex-wrap gap-2 mb-3">
                                                {[
                                                    { key: "platform", label: tx("צבעי המערכת") },
                                                    { key: "black_gold", label: tx("שחור-זהב (VIP)") },
                                                    { key: "purple_classic", label: tx("סגול קלאסי") },
                                                    { key: "cream_rose", label: tx("שמנת-רוזגולד") },
                                                ].map(t => (
                                                    <button
                                                        key={t.key}
                                                        type="button"
                                                        onClick={() => handleChange("gift_voucher_theme", t.key)}
                                                        className={`px-4 py-2 rounded-control text-sm font-bold border-2 transition-colors ${settings.gift_voucher_theme === t.key ? "bg-brand border-brand-text text-on-brand" : "bg-white border-brand/25 text-ink-muted hover:border-brand-text"}`}
                                                    >
                                                        {t.label}
                                                    </button>
                                                ))}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handlePreviewVoucher(settings.gift_voucher_theme || "platform")}
                                                disabled={voucherPreviewLoading}
                                                className="text-sm font-semibold text-brand-text bg-white border border-brand/25 rounded-control px-4 py-2 hover:bg-brand-soft-strong transition-colors disabled:opacity-50"
                                            >
                                                {voucherPreviewLoading ? tx("טוען תצוגה מקדימה...") : tx("הצג דוגמה איך זה ייראה")}
                                            </button>
                                            {voucherPreviewErr && (
                                                <p className="text-sm text-danger mt-2">{voucherPreviewErr}</p>
                                            )}
                                            {voucherPreviewImage && (
                                                <div className="mt-4">
                                                    <img src={voucherPreviewImage} alt={tx("תצוגה מקדימה של שובר גיפט קארד")} className="w-full max-w-md rounded-card border border-brand/25 shadow-raised" />
                                                </div>
                                            )}
                                            </>)}
                                        </div>
                                        </>)}
                                        </></PlanLock>

                                        {plan.has("customer_club") && (<>
                                        <div className="bg-brand-soft p-6 rounded-card border border-brand/25 md:col-span-2">
                                            <label className="block text-base font-bold text-ink mb-2">{tx("שליחה ידנית של הודעות יומולדת")}</label>
                                            <p className="text-sm text-ink-muted mb-4">
                                                {tx("המערכת שולחת אוטומטית כל יום הודעת יומולדת אישית + קופון לכל חבר מועדון, יומיים לפני יום ההולדת שלו. לחץ כאן כדי להריץ את הסבב של היום ידנית (למי שיומולדתו בעוד יומיים).")}
                                            </p>
                                            <button
                                                type="button"
                                                onClick={handleBirthdaySweep}
                                                disabled={birthdaySweepLoading}
                                                className="px-5 py-2.5 bg-brand hover:bg-brand disabled:opacity-50 text-on-brand font-semibold rounded-control transition-colors text-sm"
                                            >
                                                {birthdaySweepLoading ? tx("שולח...") : tx("שלח הודעות יומולדת עכשיו")}
                                            </button>
                                            {birthdaySweepResult && (
                                                <p className={`mt-3 text-sm font-semibold ${birthdaySweepResult.ok ? "text-success" : "text-danger"}`}>
                                                    {birthdaySweepResult.ok
                                                        ? birthdaySweepResult.messages_enqueued > 0
                                                            ? tx("נשלחו {0} הודעות בהצלחה", { 0: birthdaySweepResult.messages_enqueued })
                                                            : tx("אין לקוחות חדשים לשלוח — כולם כבר קיבלו הודעה")
                                                        : tx("שגיאה בשליחה")}
                                                </p>
                                            )}
                                        </div>

                                        <div className="bg-warning-soft p-6 rounded-card border border-warning/25 md:col-span-2">
                                            <label className="block text-base font-bold text-ink mb-2">{tx("שליחה רטרואקטיבית של הודעת ברוכים הבאים")}</label>
                                            <p className="text-sm text-ink-muted mb-4">{tx("חברי מועדון שנרשמו בעבר ולא קיבלו הודעת ברוכים הבאים — לחץ לשלוח להם עכשיו.")}</p>
                                            <button
                                                type="button"
                                                onClick={handleRetroactiveWelcome}
                                                disabled={retroLoading}
                                                className="px-5 py-2.5 bg-warning hover:bg-warning/90 disabled:opacity-50 text-white font-semibold rounded-control transition-colors text-sm"
                                            >
                                                {retroLoading ? tx("שולח...") : tx("שלח הודעות לחברים שהפספסו")}
                                            </button>
                                            {retroResult && (
                                                <div className="mt-3">
                                                    <p className="text-sm font-semibold text-success">
                                                        {tx("נשלח ל-")}{retroResult.processed}{tx(" לקוחות ")}{retroResult.failed > 0 ? tx("• {0} נכשלו", { 0: retroResult.failed }) : "✓"}
                                                    </p>
                                                    {retroResult.clients?.length > 0 && (
                                                        <ul className="mt-2 text-xs text-ink-muted space-y-0.5">
                                                            {retroResult.clients.map(c => <li key={c.id}>• {c.name}</li>)}
                                                        </ul>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                        </>)}

                                        <div className="bg-surface-muted p-6 rounded-card border border-line md:col-span-2 flex items-center justify-between gap-4 flex-wrap">
                                            <div>
                                                <label className="block text-base font-bold text-ink mb-1">{tx("טמפלטים לכותרת טיפול")}</label>
                                                <p className="text-sm text-ink-muted">
                                                    {tx("עברו ל")}<strong>{tx("קטלוג השירותים")}</strong> {tx("— שם מגדירים שירות פעם אחת (כולל מקדמה והוראות טיפול), וזה חל בכל מקום: קביעת תור ביומן, וגם קביעת תור עצמאית דרך BizFind. לא צריך יותר להגדיר את אותו הדבר פעמיים.")}
                                                </p>
                                            </div>
                                            <Link href="/services" className="bg-ink hover:bg-ink-muted text-white px-5 py-2.5 rounded-control font-bold text-sm transition-colors whitespace-nowrap">
                                                {tx("פתח קטלוג שירותים ←")}
                                            </Link>
                                        </div>

                                    </div>
                                </div>

                                {/* Online Self-Booking */}
                                <div className="bg-white rounded-card border border-line shadow-raised p-6">
                                    <div className="flex items-center justify-between mb-4">
                                        <div>
                                            <h4 className="text-lg font-bold text-ink">{tx("קביעת תורים אונליין")}</h4>
                                            <p className="text-sm text-ink-muted mt-0.5">{tx("לקוחות יוכלו לקבוע תור בעצמם דרך עמוד ציבורי")}</p>
                                        </div>
                                        <Switch checked={!!settings.self_booking_enabled} onChange={v => handleChange("self_booking_enabled", v)} onColor="bg-success" label={tx("קביעת תורים אונליין")} />
                                    </div>

                                    {!settings.self_booking_enabled && (
                                        <label className="flex items-center justify-between gap-3 pt-3 border-t border-line cursor-pointer">
                                            <span className="text-sm text-ink-muted">{tx("הראה תזכורת ביומן כל עוד זה כבוי")}</span>
                                            <input
                                                type="checkbox"
                                                checked={showBookingBannerPref}
                                                onChange={e => toggleBookingBannerPref(e.target.checked)}
                                                className="w-4 h-4 rounded accent-emerald-600"
                                            />
                                        </label>
                                    )}

                                    {settings.self_booking_enabled && (
                                        <div className="space-y-4 pt-3 border-t border-line">
                                            <div>
                                                <label className="block text-sm font-semibold text-ink mb-1">{tx("משך חריץ ברירת מחדל (דקות)")}</label>
                                                <p className="text-xs text-ink-subtle mb-2">{tx("כשלא הוגדר משך לשירות ספציפי")}</p>
                                                <input
                                                    type="number" min={5} max={480} step={5}
                                                    value={settings.self_booking_slot_minutes ?? 60}
                                                    onChange={e => handleChange("self_booking_slot_minutes", parseInt(e.target.value) || 60)}
                                                    className="w-24 text-center bg-white border border-line rounded-control px-3 py-2 font-semibold outline-none focus:ring-2 focus:ring-brand-text" dir="ltr"
                                                />
                                            </div>

                                            {settings.studio_slug && (
                                                <div className="bg-success-soft border border-success/25 rounded-control p-4">
                                                    <p className="text-sm font-semibold text-success mb-2">{tx("קישור לקביעת תור:")}</p>
                                                    <div className="flex gap-2 items-center">
                                                        <input
                                                            readOnly
                                                            value={`${typeof window !== "undefined" ? window.location.origin : ""}/book/${settings.studio_slug}`}
                                                            className="flex-1 bg-white text-ink-muted font-mono text-sm px-3 py-2 rounded-control border border-success/25 outline-none" dir="ltr"
                                                        />
                                                        <button
                                                            onClick={() => navigator.clipboard.writeText(`${typeof window !== "undefined" ? window.location.origin : ""}/book/${settings.studio_slug}`)}
                                                            className="px-3 py-2 bg-success-soft text-success hover:bg-success/15 font-bold rounded-control text-sm transition-colors"
                                                        >{tx("העתק")}</button>
                                                        <a
                                                            href={`/book/${settings.studio_slug}`} target="_blank"
                                                            className="px-3 py-2 bg-success text-white hover:bg-success/90 font-bold rounded-control text-sm transition-colors"
                                                        >{tx("פתח ↗")}</a>
                                                    </div>
                                                    <p className="text-xs text-success mt-2">
                                                        {tx("כל שירות צריך להיות מסומן \"זמין להזמנה אונליין\" בדף השירותים")}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* Staff push reminders — same component the calendar's own
                                    gear-menu dropdown uses (see calendar/page.tsx), so both
                                    surfaces read/write the exact same rules. */}
                                <StaffReminderRulesSettings />
                            </div>
                        )}

                        {/* 5. FINANCE TAB */}
                        {activeTab === "finance" && (
                            <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-10 relative overflow-hidden">
                                <div className="absolute top-0 start-0 w-32 h-32 bg-success/10 rounded-ee-full -z-10"></div>
                                <h3 className="text-2xl font-bold text-ink mb-6">{tx("ניהול פיננסי ומיסוי")}</h3>
                                
                                <div className="grid md:grid-cols-2 gap-8">
                                    <div className="bg-surface-muted p-6 rounded-card border border-line md:col-span-2">
                                        <label className="block text-base font-bold text-ink mb-2">{tx("הגדרות מיסוי")}</label>
                                        <p className="text-sm text-ink-muted mb-4">{tx("הכנס את אחוזי המס שלך כדי שהמערכת תציג לך כמה כסף באמת נשאר לך בכיס (נטו) אחרי הכל.")}</p>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                                            <div className="space-y-2">
                                                <span className="text-sm font-semibold text-ink">{tx("מע״מ (%)")}</span>
                                                <input
                                                    type="number"
                                                    value={settings.vat_percent ?? 0}
                                                    onChange={e => handleChange("vat_percent", parseFloat(e.target.value) || 0)}
                                                    className="w-full text-center bg-white border border-line rounded-control px-4 py-2 font-semibold text-lg outline-none focus:ring-2 focus:ring-success"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <span className="text-sm font-semibold text-ink">{tx("מס הכנסה (%)")}</span>
                                                <input
                                                    type="number"
                                                    value={settings.income_tax_percent ?? 0}
                                                    onChange={e => handleChange("income_tax_percent", parseFloat(e.target.value) || 0)}
                                                    className="w-full text-center bg-white border border-line rounded-control px-4 py-2 font-semibold text-lg outline-none focus:ring-2 focus:ring-success"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <span className="text-sm font-semibold text-ink">{tx("ביטוח לאומי (%)")}</span>
                                                <input
                                                    type="number"
                                                    value={settings.social_security_percent ?? 0}
                                                    onChange={e => handleChange("social_security_percent", parseFloat(e.target.value) || 0)}
                                                    className="w-full text-center bg-white border border-line rounded-control px-4 py-2 font-semibold text-lg outline-none focus:ring-2 focus:ring-success"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="bg-surface-muted p-6 rounded-card border border-line">
                                        <label className="block text-base font-bold text-ink mb-2">{tx("קישורי תשלום מהירים (Bit/Paybox)")}</label>
                                        <p className="text-sm text-ink-muted mb-4">{tx("קישורים אלו יצורפו לחשבוניות ולהודעות התשלום שיישלחו ללקוחות.")}</p>
                                        <div className="space-y-4">
                                            <div className="space-y-1">
                                                <span className="text-xs font-bold text-ink-muted uppercase">{tx("לינק Bit")}</span>
                                                <input data-tour="pay-bit" type="url" dir="ltr" value={settings.bit_link || ""} onChange={e => handleChange("bit_link", e.target.value)} className="w-full bg-white border border-line rounded-control px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-text" />
                                            </div>
                                            <div className="space-y-1">
                                                <span className="text-xs font-bold text-ink-muted uppercase">{tx("לינק Paybox")}</span>
                                                <input type="url" dir="ltr" value={settings.paybox_link || ""} onChange={e => handleChange("paybox_link", e.target.value)} className="w-full bg-white border border-line rounded-control px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-text" />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="bg-surface-muted p-6 rounded-card border border-line">
                                        <label className="block text-base font-bold text-ink mb-2">{tx("קישור לביקורת בגוגל ⭐")}</label>
                                        <p className="text-sm text-ink-muted mb-4">{tx("הקישור יצורף להודעת תודה לאחר תשלום בקופה (POS) כדי לעודד ביקורות.")}</p>
                                        <input type="url" dir="ltr" value={settings.review_link_google || ""} onChange={e => handleChange("review_link_google", e.target.value)}
                                            placeholder="https://g.page/r/..."
                                            className="w-full bg-white border border-line rounded-control px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-warning" />
                                    </div>

                                    <div className="md:col-span-2">
                                        <AccountantEmailCard />
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 6. INTEGRATIONS TAB */}
                        {activeTab === "integrations" && (<>
                            <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-6 md:p-10">
                                <div className="mb-8">
                                    <h3 className="text-2xl font-bold text-ink mb-2">{tx("חיבורים חיצוניים")}</h3>
                                    <p className="text-ink-muted">{tx("כל חיבור מגיע עם אשף הגדרה אישי שמנחה אותך שלב אחרי שלב.")}</p>
                                </div>

                                <div className="flex flex-col gap-4">
                                    {[
                                        {
                                            icon: CalendarDays,
                                            color: "bg-brand-soft-strong",
                                            title: "Google Calendar",
                                            desc: tx("סנכרן תורים ופגישות ישירות ליומן Google שלך"),
                                            connected: !!(settings.google_calendar_refresh_token),
                                            href: "/integrations/google-calendar",
                                            logo: null,
                                        },
                                    ].map(item => (
                                        <div key={item.href} className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5 p-4 sm:p-5 rounded-card border-2 border-line hover:border-line bg-surface-muted/50 transition-all">
                                            <div className="flex items-start gap-4 flex-1 min-w-0">
                                            <div className={`w-12 h-12 sm:w-14 sm:h-14 rounded-card ${item.color} flex items-center justify-center flex-shrink-0`}>
                                                <item.icon className="h-6 w-6 sm:h-7 sm:w-7 text-brand-text" aria-hidden />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-1">
                                                    <h4 className="font-bold text-ink text-lg">{item.title}</h4>
                                                    {item.connected ? (
                                                        <span className="text-xs font-bold px-3 py-1 rounded-full bg-success-soft text-success">{tx("מחובר ✓")}</span>
                                                    ) : (
                                                        <span className="text-xs font-bold px-3 py-1 rounded-full bg-line text-ink-muted">{tx("לא מחובר")}</span>
                                                    )}
                                                </div>
                                                <p className="text-sm text-ink-muted">{item.desc}</p>
                                            </div>
                                            </div>
                                            <Link href={item.href} className="flex-shrink-0 w-full sm:w-auto justify-center bg-ink hover:bg-ink-muted text-white px-6 py-3 sm:py-2.5 rounded-control font-bold text-sm transition-all flex items-center gap-2 whitespace-nowrap">
                                                {item.connected ? tx("ערוך הגדרות") : tx("הגדר עכשיו")} <span>←</span>
                                            </Link>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Email Settings — the business's e-mails to its clients (reply address, signature, which are sent): a business
                                setting, so among the connections, not in "החשבון שלי" */}
                            <div className="bg-white rounded-card border border-line shadow-raised p-5 md:p-6 flex items-center justify-between gap-4 flex-wrap">
                                <div className="flex items-center gap-3">
                                    <Mail className="shrink-0 h-6 w-6" aria-hidden />
                                    <div>
                                        <h3 className="font-bold text-ink">{tx("הגדרות מייל")}</h3>
                                        <p className="text-sm text-ink-muted">{tx("כתובת מענה, חתימה, ואילו מיילים נשלחים ללקוחות")}</p>
                                    </div>
                                </div>
                                <Link href="/settings/email" className="bg-ink text-white text-sm font-semibold px-5 py-2.5 rounded-control hover:bg-ink/90 transition whitespace-nowrap">
                                    {tx("פתח הגדרות מייל ←")}
                                </Link>
                            </div>
                        </>)}

                        {/* 6. MY ACCOUNT — the person's own, in one place (owner, 2026-10-14: it repeated under every tab):
                            details, password, PIN, two-step sign-in, devices, deleting */}
                        {activeTab === "account" && (
                            <div className="space-y-6">
                                {/* My Account Section */}
                                <div className="bg-white rounded-card border border-line shadow-raised p-5 md:p-6">
                                    <div className="flex items-center gap-3 mb-4">
                                        <User className="shrink-0 h-6 w-6" aria-hidden />
                                        <div>
                                            <h3 className="font-bold text-ink">{tx("הפרטים שלי")}</h3>
                                            <p className="text-sm text-ink-muted">{tx("מספר הטלפון שלך נדרש כדי שתוכל לשחזר סיסמה דרך וואטסאפ")}</p>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                                        <div>
                                            <label className="text-xs font-semibold text-ink-muted block mb-1.5">{tx("אימייל")}</label>
                                            <input value={myEmail} disabled dir="ltr" className="w-full border rounded-control px-4 py-2 bg-surface-muted text-ink-subtle text-sm" />
                                        </div>
                                        <div>
                                            <label className="text-xs font-semibold text-ink-muted block mb-1.5">{tx("טלפון")}</label>
                                            <div className="flex gap-2">
                                                <input
                                                    value={myPhone}
                                                    onChange={e => setMyPhone(e.target.value)}
                                                    placeholder="050-1234567"
                                                    dir="ltr"
                                                    className="flex-1 border rounded-control px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-ink/20"
                                                />
                                                <button
                                                    onClick={saveMyPhone}
                                                    disabled={myPhoneSaving}
                                                    className="bg-ink text-white text-sm font-semibold px-4 py-2 rounded-control hover:bg-ink/90 disabled:opacity-50 transition"
                                                >
                                                    {myPhoneSaving ? tx("שומר...") : tx("שמור")}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                    {myPhoneMsg && (
                                        <div className={`text-sm rounded-control px-4 py-3 mt-3 ${myPhoneMsg.startsWith("✓") ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
                                            {myPhoneMsg}
                                        </div>
                                    )}
                                </div>

                                {/* the password — an owner could change it only through "forgot password" until 2026-10-14 */}
                                <div className="bg-white rounded-card border border-line shadow-raised p-5 md:p-6">
                                    <div className="flex items-center gap-3 mb-4">
                                        <KeyRound className="w-6 h-6 text-ink-muted shrink-0" aria-hidden />
                                        <div>
                                            <h3 className="font-bold text-ink">{tx("סיסמה")}</h3>
                                            <p className="text-sm text-ink-muted">{tx("הסיסמה שבה נכנסים למערכת")}</p>
                                        </div>
                                    </div>
                                    <ChangePasswordForm />
                                </div>

                                {/* the PIN — a discount at the till and the export (security/pin) */}
                                <div className="bg-white rounded-card border border-line shadow-raised p-5 md:p-6 flex items-center justify-between gap-4 flex-wrap">
                                    <div className="flex items-center gap-3">
                                        <LockKeyhole className="w-6 h-6 text-ink-muted shrink-0" aria-hidden />
                                        <div>
                                            <h3 className="font-bold text-ink">{tx("קוד PIN")}</h3>
                                            <p className="text-sm text-ink-muted">{tx("4 ספרות — לאישור הנחה בקופה ולייצוא הלקוחות")}</p>
                                        </div>
                                    </div>
                                    <button type="button" onClick={() => setPinMode(hasPin ? "change" : "set")}
                                        className="bg-ink text-white text-sm font-semibold px-5 py-2.5 rounded-control hover:bg-ink-muted transition whitespace-nowrap">
                                        {hasPin ? tx("שינוי קוד PIN") : tx("הגדרת קוד PIN")}
                                    </button>
                                </div>

                                {/* 2FA Section */}
                                <div className="bg-white rounded-card border border-line shadow-raised p-5 md:p-6">
                                    <div className="flex items-center gap-3 mb-4">
                                        <LockKeyhole className="shrink-0 h-6 w-6" aria-hidden />
                                        <div>
                                            <h3 className="font-bold text-ink">{tx("אימות דו-שלבי (2FA)")}</h3>
                                            <p className="text-sm text-ink-muted">{tx("הגן על החשבון שלך עם קוד נוסף בכניסה")}</p>
                                        </div>
                                        <span className={`ms-auto text-xs font-semibold px-3 py-1 rounded-full ${totpEnabled ? "bg-success-soft text-success" : "bg-surface-muted text-ink-muted"}`}>
                                            {totpEnabled ? tx("מופעל ✓") : tx("כבוי")}
                                        </span>
                                    </div>

                                    {totpMsg && (
                                        <div className={`text-sm rounded-control px-4 py-3 mb-4 ${totpMsg.startsWith("✓") ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
                                            {totpMsg}
                                        </div>
                                    )}

                                    {!totpEnabled && !totpSetupUri && (
                                        <button
                                            onClick={async () => {
                                                setTotpLoading(true);
                                                setTotpMsg(null);
                                                try {
                                                    const data = await apiFetch<{ secret: string; otpauth_uri: string }>("/api/auth/2fa/setup");
                                                    setTotpSetupSecret(data.secret);
                                                    setTotpSetupUri(data.otpauth_uri);
                                                    const QRCode = (await import("qrcode")).default;
                                                    setTotpQr(await QRCode.toDataURL(data.otpauth_uri));
                                                } catch {
                                                    setTotpMsg(tx("שגיאה בטעינת ה-QR"));
                                                } finally {
                                                    setTotpLoading(false);
                                                }
                                            }}
                                            disabled={totpLoading}
                                            className="bg-ink text-white text-sm font-semibold px-5 py-2.5 rounded-control hover:bg-ink/90 disabled:opacity-50 transition"
                                        >
                                            {totpLoading ? tx("טוען...") : tx("הפעל אימות דו-שלבי")}
                                        </button>
                                    )}

                                    {!totpEnabled && totpSetupUri && (
                                        <div className="space-y-4">
                                            <p className="text-sm text-ink-muted">{tx("סרוק את ה-QR באפליקציית אימות (Google Authenticator / Authy):")}</p>
                                            {totpQr && <img src={totpQr} alt="QR Code" className="w-44 h-44 rounded-control border" />}
                                            <p className="text-xs text-ink-subtle font-mono break-all">{tx("או הכנס ידנית: ")}<span className="font-bold text-ink">{totpSetupSecret}</span></p>
                                            <div className="flex gap-3">
                                                <input
                                                    type="text"
                                                    inputMode="numeric"
                                                    maxLength={6}
                                                    value={totpCode}
                                                    onChange={e => setTotpCode(e.target.value.replace(/\D/g, ""))}
                                                    placeholder={tx("הכנס קוד 6 ספרות")}
                                                    dir="ltr"
                                                    className="flex-1 border rounded-control px-4 py-2 text-center font-mono text-lg tracking-widest outline-none focus:ring-2 focus:ring-ink/20"
                                                />
                                                <button
                                                    onClick={async () => {
                                                        setTotpLoading(true);
                                                        setTotpMsg(null);
                                                        try {
                                                            await apiFetch("/api/auth/2fa/enable", {
                                                                method: "POST",
                                                                body: JSON.stringify({ secret: totpSetupSecret, code: totpCode }),
                                                            });
                                                            setTotpEnabled(true);
                                                            setTotpSetupUri(null);
                                                            setTotpSetupSecret(null);
                                                            setTotpQr(null);
                                                            setTotpCode("");
                                                            setTotpMsg(
                                                                tx("✓ אימות דו-שלבי הופעל בהצלחה. החיבור הנוכחי שלך ימשיך כרגיל — ") +
                                                                tx("הקוד יידרש רק בפעם הבאה שתתחבר מחדש למערכת (אחרי יציאה, או באפליקציה אחרי כמה שבועות). ") +
                                                                tx("שמור על אפליקציית האימות שלך — בלעדיה לא תוכל להתחבר.")
                                                            );
                                                        } catch (e: unknown) {
                                                            setTotpMsg((e as Error)?.message || tx("קוד שגוי"));
                                                        } finally {
                                                            setTotpLoading(false);
                                                        }
                                                    }}
                                                    disabled={totpLoading || totpCode.length < 6}
                                                    className="bg-ink text-white text-sm font-semibold px-5 py-2.5 rounded-control hover:bg-ink/90 disabled:opacity-50 transition"
                                                >
                                                    {totpLoading ? tx("מאמת...") : tx("אמת והפעל")}
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {totpEnabled && (
                                        <div className="space-y-3">
                                            <p className="text-sm text-ink-muted">{tx("להשבתה, הכנס קוד מאפליקציית האימות:")}</p>
                                            <div className="flex gap-3">
                                                <input
                                                    type="text"
                                                    inputMode="numeric"
                                                    maxLength={6}
                                                    value={totpCode}
                                                    onChange={e => setTotpCode(e.target.value.replace(/\D/g, ""))}
                                                    placeholder={tx("קוד 6 ספרות")}
                                                    dir="ltr"
                                                    className="flex-1 border rounded-control px-4 py-2 text-center font-mono text-lg tracking-widest outline-none focus:ring-2 focus:ring-ink/20"
                                                />
                                                <button
                                                    onClick={async () => {
                                                        setTotpLoading(true);
                                                        setTotpMsg(null);
                                                        try {
                                                            await apiFetch("/api/auth/2fa/disable", {
                                                                method: "POST",
                                                                body: JSON.stringify({ code: totpCode }),
                                                            });
                                                            setTotpEnabled(false);
                                                            setTotpCode("");
                                                            setTotpMsg(tx("✓ אימות דו-שלבי הושבת"));
                                                        } catch (e: unknown) {
                                                            setTotpMsg((e as Error)?.message || tx("קוד שגוי"));
                                                        } finally {
                                                            setTotpLoading(false);
                                                        }
                                                    }}
                                                    disabled={totpLoading || totpCode.length < 6}
                                                    className="border border-danger/25 text-danger text-sm font-semibold px-5 py-2.5 rounded-control hover:bg-danger-soft disabled:opacity-50 transition"
                                                >
                                                    {totpLoading ? "..." : tx("השבת")}
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                </div>

                                <MySessionsSettings />

                                <DeleteAccountSettings />
                            </div>
                        )}

                    </div>
                </div>

                {pinMode && (
                    <PinModal mode={pinMode} heading={pinMode === "change" ? tx("שינוי קוד PIN") : tx("הגדרת קוד PIN")}
                        onClose={() => setPinMode(null)}
                        onSuccess={() => { setPinMode(null); setHasPin(true); setMsg(tx("קוד ה-PIN נשמר")); setTimeout(() => setMsg(null), 2500); }} />
                )}

                {activeTab !== "account" && (<>
                {/* room for the save bar, so it never covers the last section */}
                <div aria-hidden className="h-28 md:h-24" />

                {/* Save — a full-width bar above the bottom bar on a phone, a floating button on a computer */}
                <div data-tour="settings-save" className="fixed inset-x-0 z-40 px-4 bottom-[calc(72px+env(safe-area-inset-bottom,0px))] md:inset-x-auto md:px-0 md:bottom-10 md:left-1/2 md:-translate-x-1/2">
                    <button
                        onClick={handleSave}
                        disabled={saving}
                        className={`group relative overflow-hidden w-full md:w-auto justify-center whitespace-nowrap px-6 md:px-10 py-3.5 md:py-4 rounded-card font-bold text-on-brand shadow-overlay transition-all duration-300 flex items-center gap-3 ${saving ? 'bg-ink-subtle scale-95' : 'bg-brand hover:bg-brand-hover md:hover:-translate-y-1 active:scale-95'
                            }`}
                    >
                        {saving && (
                            <div className="w-5 h-5 border-2 border-on-brand/30 border-t-on-brand rounded-full animate-spin"></div>
                        )}
                        <span className="relative z-10">{saving ? tx("שומר שינויים...") : tx("שמור הגדרות העסק")}</span>
                        {!saving && <Sparkles className="group-hover:translate-x-1 transition-transform shrink-0 h-5 w-5" aria-hidden />}
                    </button>
                </div>
                </>)}

            </AppShell>
        </RequireAuth>
    );
}

// ── Accountant email (moved here from /invoices' Settings tab) ─────────────
// Self-contained — reads/writes app/api/invoice_routes.py's accountant_email
// endpoints directly rather than piggybacking on this page's own `settings`
// (a different backend resource, app/models/studio_settings.py) or the
// invoices page's own settings state.
function AccountantEmailCard() {
    const [email, setEmail] = useState("");
    const [loaded, setLoaded] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveMsg, setSaveMsg] = useState<string | null>(null);

    const today = new Date();
    const firstOfMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
    const lastOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const lastOfMonthStr = `${lastOfMonth.getFullYear()}-${String(lastOfMonth.getMonth() + 1).padStart(2, "0")}-${String(lastOfMonth.getDate()).padStart(2, "0")}`;
    const [sendFrom, setSendFrom] = useState(firstOfMonth);
    const [sendTo, setSendTo] = useState(lastOfMonthStr);
    const [sending, setSending] = useState(false);
    const [sendMsg, setSendMsg] = useState<string | null>(null);

    useEffect(() => {
        apiFetch<{ accountant_email?: string | null }>("/api/invoices/settings")
            .then(s => setEmail(s.accountant_email || ""))
            .catch(() => {})
            .finally(() => setLoaded(true));
    }, []);

    const saveEmail = async () => {
        setSaving(true);
        setSaveMsg(null);
        try {
            await apiFetch("/api/invoices/settings/accountant-email", {
                method: "PATCH",
                body: JSON.stringify({ accountant_email: email }),
            });
            setSaveMsg(tx("נשמר ✓"));
        } catch {
            setSaveMsg(tx("שגיאה בשמירה"));
        } finally {
            setSaving(false);
            setTimeout(() => setSaveMsg(null), 3000);
        }
    };

    const sendNow = async () => {
        if (!email) { setSendMsg(tx("הזן מייל רואה חשבון קודם")); return; }
        setSending(true);
        setSendMsg(null);
        try {
            const res = await apiFetch<{ sent: number }>("/api/invoices/send-to-accountant", {
                method: "POST",
                body: JSON.stringify({ date_from: sendFrom, date_to: sendTo }),
            });
            setSendMsg(tx("נשלח ✓ — {0} מסמכים", { 0: res.sent }));
        } catch (e: unknown) {
            setSendMsg((e as { message?: string })?.message || tx("שגיאה בשליחה"));
        } finally {
            setSending(false);
            setTimeout(() => setSendMsg(null), 5000);
        }
    };

    if (!loaded) return null;

    return (
        <div className="bg-success-soft p-6 rounded-card border border-success/25">
            <label className="block text-base font-bold text-success mb-2">{tx("מייל רואה חשבון")}</label>
            <p className="text-sm text-success/80 mb-4">
                {tx("כתובת המייל שאליה יישלחו חשבוניות/קבלות ידנית, וגם דוחות הוצאות ספציפיים שתשלח מעמוד ההוצאות.")}
            </p>
            <div className="flex gap-2 mb-4">
                <input
                    type="email" dir="ltr" placeholder="accountant@example.com"
                    value={email} onChange={e => setEmail(e.target.value)}
                    className="flex-1 bg-white border border-success/25 rounded-control px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-success"
                />
                <button type="button" onClick={saveEmail} disabled={saving}
                    className="px-4 py-2 rounded-control bg-success hover:bg-success/90 text-white text-sm font-bold disabled:opacity-60 whitespace-nowrap">
                    {saving ? "..." : tx("שמור")}
                </button>
            </div>
            {saveMsg && <div className={`text-sm font-semibold mb-4 ${saveMsg.includes("✓") ? "text-success" : "text-danger"}`}>{saveMsg}</div>}

            <div className="border-t border-success/25 pt-4">
                <label className="block text-sm font-semibold text-success mb-2">{tx("שלח מסמכים לרואה חשבון לפי תקופה")}</label>
                <div className="flex flex-wrap items-center gap-2 mb-3">
                    <PickerBox type="date" label={tx("מתאריך")} value={sendFrom} onChange={v => setSendFrom(v)} className="px-3 py-2 rounded-control border border-success/25 text-sm bg-white text-start" />
                    <span className="text-success font-bold">{tx("עד")}</span>
                    <PickerBox type="date" label={tx("עד תאריך")} value={sendTo} onChange={v => setSendTo(v)} className="px-3 py-2 rounded-control border border-success/25 text-sm bg-white text-start" />
                </div>
                <button type="button" onClick={sendNow} disabled={sending || !email}
                    className="px-5 py-2 rounded-control bg-success hover:bg-success/90 text-white text-sm font-bold disabled:opacity-60 disabled:cursor-not-allowed">
                    {sending ? tx("שולח...") : tx("שלח לרואה חשבון")}
                </button>
                {sendMsg && <div className={`mt-2 text-sm font-semibold ${sendMsg.includes("✓") ? "text-success" : "text-danger"}`}>{sendMsg}</div>}
                <p className="mt-2 text-xs text-success/70">{tx("ישלח סיכום טקסטואלי של כל הקבלות והחשבוניות בטווח לכתובת המייל שהוגדרה.")}</p>
            </div>
        </div>
    );
}
