"use client";

import PickerBox from "@/components/ui/picker-box";
import { usePlan } from "@/lib/usePlan";
import { useEffect, useRef, useState } from "react";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import { apiFetch, API_BASE } from "@/lib/api";
import { toast } from "@/lib/toast";
import { Cake, ClipboardList, CreditCard, Hand, Lightbulb, Moon, Paperclip, Save, Star, Trash2 } from "lucide-react";

import { tx, intl } from "@/lib/i18n";
type Broadcast = {
    id: string;
    title: string;
    body: string;
    audience: string;
    scheduled_at: string;
    status: string;
    recipient_count: number;
    sent_count: number;
    media_url?: string | null;
    created_at: string;
    // how many of its recipients set an appointment after it, up to 30 days (app/services/viki_learning.py)
    result?: { recipients: number; booked: number; appointments: number; revenue: number; days: number };
};

type AutomationSettings = {
    welcome_wa_template?: string | null;
    non_member_wa_template?: string | null;
    birthday_wa_template?: string | null;
    bit_link?: string | null;
    paybox_link?: string | null;
    studio_address?: string | null;
    studio_name?: string | null;
    gift_card_sales_enabled?: boolean;   // the owner sells gift cards (app/services/service_switches.py)
};

const AUDIENCE_LABELS: Record<string, string> = {
    all: tx("כל הלקוחות"),
    club: tx("חברי מועדון בלבד"),
    non_club: tx("לא חברי מועדון"),
    lapsed: tx("לקוחות שלא חזרו חודשיים"),
};

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
    scheduled: { label: tx("מתוזמן"), color: "bg-brand-soft-strong text-brand-text" },
    processing: { label: tx("בשליחה..."), color: "bg-warning-soft text-warning" },
    sent: { label: tx("נשלח"), color: "bg-success-soft text-success" },
    canceled: { label: tx("בוטל"), color: "bg-surface-muted text-ink-muted" },
};

// Templates that are relevant for broadcast use
interface SavedText { id: string; name: string; body: string }

const BROADCAST_TEMPLATES = [
    { key: "non_member_wa_template", label: tx("הזמנה למועדון לקוחות"), icon: Star, desc: tx("שלח ללקוחות שאינם חברים") },
    { key: "welcome_wa_template", label: tx("ברוך הבא / עדכון כללי"), icon: Hand, desc: tx("הודעת ברוכים הבאים או כללית") },
    { key: "birthday_wa_template", label: tx("הודעת יום הולדת"), icon: Cake, desc: tx("מבצע / הטבה ליום הולדת") },
];

export default function BroadcastsPage() {
    const plan = usePlan();            // paying with points, the club's and the gift card's links follow the plan
    const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [saving, setSaving] = useState(false);
    const [canceling, setCanceling] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    // Shabbat block setting
    const [blockShabbat, setBlockShabbat] = useState(false);

    // Automation settings (templates + links)
    const [autoSettings, setAutoSettings] = useState<AutomationSettings>({});
    const [studioId, setStudioId] = useState<string>("");

    // Form state
    const [title, setTitle] = useState("");
    const [body, setBody] = useState("");
    const [audience, setAudience] = useState("all");
    const [scheduledAt, setScheduledAt] = useState("");
    const [testPhone, setTestPhone] = useState("");
    const [sendingTest, setSendingTest] = useState(false);
    const [testResult, setTestResult] = useState<string | null>(null);
    const [testOk, setTestOk] = useState(false);          // the line's colour — no longer read from a ✅ in its text

    // Template picker
    const [showTemplates, setShowTemplates] = useState(false);

    // Media state
    const [mediaUrl, setMediaUrl] = useState<string | null>(null);
    const [mediaPreview, setMediaPreview] = useState<string | null>(null);
    const [mediaIsVideo, setMediaIsVideo] = useState(false);
    const [uploading, setUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    // the business's own saved texts (the owner, 2026-12-01: "have it ready in the system") — api/broadcast_routes
    const [savedTexts, setSavedTexts] = useState<SavedText[]>([]);

    const load = async () => {
        try {
            const data = await apiFetch<Broadcast[]>("/api/broadcasts");
            setBroadcasts(data);
        } catch { /* silent */ }
        finally { setLoading(false); }
        apiFetch<{ templates: SavedText[] }>("/api/broadcasts/templates")
            .then(r => setSavedTexts(r.templates || [])).catch(() => {});
    };

    const saveAsTemplate = async () => {
        if (!body.trim()) return;
        const name = window.prompt(tx("שם לתבנית (למשל: מבצע דצמבר)"), title || "");
        if (!name || !name.trim()) return;
        try {
            const r = await apiFetch<{ templates: SavedText[] }>("/api/broadcasts/templates",
                { method: "POST", body: JSON.stringify({ name: name.trim().slice(0, 80), body }) });
            setSavedTexts(r.templates);
            toast.success(tx("התבנית נשמרה — היא מחכה ב\"בחר מטמפלט\""));
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("השמירה נכשלה"));
        }
    };

    const deleteSavedText = async (id: string, name: string) => {
        if (!confirm(tx("למחוק את התבנית \"{0}\"?", { 0: name }))) return;
        try {
            const r = await apiFetch<{ templates: SavedText[] }>(`/api/broadcasts/templates/${id}`, { method: "DELETE" });
            setSavedTexts(r.templates);
        } catch { toast.error(tx("המחיקה נכשלה")); }
    };

    // from ויקי's suggestion ("לשלוח להם הודעה"): the form open, to the audience she meant (services/viki)
    useEffect(() => {
        const asked = new URLSearchParams(window.location.search).get("audience");
        if (asked && asked in AUDIENCE_LABELS) { setAudience(asked); setShowForm(true); }
    }, []);

    useEffect(() => {
        load();
        Promise.all([
            apiFetch<{ block_shabbat_messages: boolean }>("/api/studio/automation"),
            apiFetch<AutomationSettings>("/api/studio/automation"),
            apiFetch<{ studio_id: string }>("/api/auth/me"),
        ]).then(([shabbat, settings, me]) => {
            setBlockShabbat((shabbat as any).block_shabbat_messages ?? false);
            setAutoSettings(settings);
            setStudioId(me.studio_id);
        }).catch(() => {});
    }, []);

    const clubJoinLink = studioId
        ? `${typeof window !== "undefined" ? window.location.origin : ""}/join/${studioId}`
        : "";

    const giftCardShopLink = studioId
        ? `${typeof window !== "undefined" ? window.location.origin : ""}/gift/${studioId}`
        : "";

    // Insert text at cursor position in textarea
    const insertAtCursor = (text: string) => {
        const ta = textareaRef.current;
        if (!ta) {
            setBody(prev => prev ? prev + "\n" + text : text);
            return;
        }
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const before = body.slice(0, start);
        const after = body.slice(end);
        const separator = before && !before.endsWith("\n") ? "\n" : "";
        const newBody = before + separator + text + after;
        setBody(newBody);
        // Restore cursor
        setTimeout(() => {
            ta.focus();
            const pos = start + separator.length + text.length;
            ta.setSelectionRange(pos, pos);
        }, 0);
    };

    const applyTemplate = (templateBody: string) => {
        setBody(templateBody);
        setShowTemplates(false);
    };

    const appendTemplate = (templateBody: string) => {
        setBody(prev => prev ? prev + "\n\n" + templateBody : templateBody);
        setShowTemplates(false);
    };

    const resetForm = () => {
        setTitle(""); setBody(""); setAudience("all"); setScheduledAt("");
        setMediaUrl(null); setMediaPreview(null); setMediaIsVideo(false);
        setShowTemplates(false);
        setError(null);
    };

    const handleMediaSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const isVid = file.type.startsWith("video/");
        setMediaIsVideo(isVid);
        setMediaPreview(URL.createObjectURL(file));
        setUploading(true);
        setMediaUrl(null);
        try {
            const form = new FormData();
            form.append("file", file);
            const token = typeof window !== "undefined" ? localStorage.getItem("bizcontrol_token") : null;
            const res = await fetch(`${API_BASE}/api/broadcasts/upload-media`, {
                method: "POST",
                headers: token ? { Authorization: `Bearer ${token}` } : {},
                body: form,
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err?.detail || tx("שגיאה בהעלאה"));
            }
            const data = await res.json();
            setMediaUrl(data.url);
        } catch (err: any) {
            setError(err?.message || tx("שגיאה בהעלאת הקובץ"));
            setMediaPreview(null);
            setMediaIsVideo(false);
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const removeMedia = () => {
        setMediaUrl(null);
        setMediaPreview(null);
        setMediaIsVideo(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const handleCreate = async () => {
        if (!title.trim() || !body.trim() || !scheduledAt) {
            setError(tx("יש למלא כותרת, הודעה ותאריך שליחה"));
            return;
        }
        const dt = new Date(scheduledAt);
        if (dt <= new Date()) {
            setError(tx("התאריך חייב להיות בעתיד"));
            return;
        }
        if (uploading) {
            setError(tx("אנא המתן לסיום העלאת הקובץ"));
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await apiFetch("/api/broadcasts", {
                method: "POST",
                body: JSON.stringify({
                    title: title.trim(),
                    body: body.trim(),
                    audience,
                    scheduled_at: dt.toISOString(),
                    media_url: mediaUrl || null,
                }),
            });
            setSuccess(tx("התפוצה נקבעה בהצלחה"));
            setShowForm(false);
            resetForm();
            load();
            setTimeout(() => setSuccess(null), 4000);
        } catch (e: any) {
            setError(e?.message || tx("שגיאה ביצירת תפוצה"));
        } finally {
            setSaving(false);
        }
    };

    const handleSendTest = async () => {
        setTestOk(false);
        if (!body.trim()) { setTestResult(tx("יש לכתוב תוכן הודעה קודם")); return; }
        if (!testPhone.trim()) { setTestResult(tx("יש להזין מספר טלפון לבדיקה")); return; }
        setSendingTest(true);
        setTestResult(null);
        try {
            await apiFetch("/api/broadcasts/test", {
                method: "POST",
                body: JSON.stringify({ body: body.trim(), phone: testPhone.trim(), media_url: mediaUrl || null }),
            });
            setTestOk(true);
            setTestResult(tx("הודעת בדיקה נשלחה ל-{0}", { 0: testPhone.trim() }));
        } catch (e: any) {
            setTestResult(tx("שגיאה: {0}", { 0: e?.message || tx("שגיאה בשליחה") }));
        } finally {
            setSendingTest(false);
        }
    };

    const handleDuplicate = (b: Broadcast) => {
        setTitle(b.title);
        setBody(b.body);
        setAudience(b.audience);
        setScheduledAt("");
        if (b.media_url) {
            setMediaUrl(b.media_url);
            setMediaPreview(b.media_url);
            setMediaIsVideo(/\.(mp4|mov|avi|3gp|webm)(\?|$)/i.test(b.media_url));
        } else {
            setMediaUrl(null); setMediaPreview(null); setMediaIsVideo(false);
        }
        setShowTemplates(false);
        setError(null);
        setSuccess(null);
        setShowForm(true);
        if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const handleCancel = async (id: string) => {
        if (!confirm(tx("לבטל את התפוצה הזו?"))) return;
        setCanceling(id);
        try {
            await apiFetch(`/api/broadcasts/${id}`, { method: "DELETE" });
            load();
        } catch (e: any) {
            alert(e?.message || tx("שגיאה בביטול"));
        } finally {
            setCanceling(null);
        }
    };

    const upcoming = broadcasts.filter(b => b.status === "scheduled");
    const past = broadcasts.filter(b => b.status !== "scheduled");

    return (
        <RequireAuth>
            <AppShell title={tx("הודעות תפוצה")}>
                <div className="space-y-6 max-w-3xl mx-auto">

                    {/* Header */}
                    <div className="flex items-center justify-between">
                        <div>
                            <h1 className="text-2xl font-bold text-ink">{tx("הודעות תפוצה")}</h1>
                            <p className="text-sm text-ink-muted mt-0.5">{tx("שלח הודעת וואטסאפ לקבוצת לקוחות בתאריך ושעה שתבחר")}</p>
                        </div>
                        {!showForm && (
                            <button
                                type="button"
                                onClick={() => { setShowForm(true); setError(null); }}
                                className="px-5 py-2.5 bg-ink text-white text-sm font-bold rounded-control hover:bg-ink-muted transition"
                            >
                                {tx("+ תפוצה חדשה")}
                            </button>
                        )}
                    </div>

                    {success && (
                        <div className="bg-success-soft border border-success/25 text-success text-sm rounded-control px-4 py-3 font-medium">{success}</div>
                    )}

                    {/* New broadcast form */}
                    {showForm && (
                        <div className="bg-white rounded-card border-2 border-line shadow-raised p-6 space-y-4">
                            <h2 className="font-bold text-ink text-lg">{tx("תפוצה חדשה")}</h2>

                            <div>
                                <label className="block text-sm font-semibold text-ink mb-1.5">{tx("כותרת פנימית (לא נשלחת ללקוח)")}</label>
                                <input
                                    type="text"
                                    placeholder={tx("למשל: \"מבצע חגי קיץ\"")}
                                    value={title}
                                    onChange={e => setTitle(e.target.value)}
                                    className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-line-strong"
                                />
                            </div>

                            {/* Message body + toolbar */}
                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label className="text-sm font-semibold text-ink">{tx("תוכן ההודעה")}</label>
                                    <button
                                        type="button"
                                        onClick={() => setShowTemplates(v => !v)}
                                        className="text-xs font-semibold text-brand-text hover:text-brand-text flex items-center gap-1"
                                    >
                                        <ClipboardList className="h-4 w-4" aria-hidden />{showTemplates ? tx("הסתר טמפלטים") : tx("בחר מטמפלט")}
                                    </button>
                                </div>

                                {/* Template picker panel */}
                                {showTemplates && (
                                    <div className="mb-3 bg-brand-soft border border-brand/25 rounded-control p-3 space-y-2">
                                        <div className="text-xs font-bold text-brand-text mb-1">{tx("בחר טמפלט — לחץ להחלפה או להוספה בסוף")}</div>
                                        {savedTexts.map(t => (
                                            <div key={t.id} className="bg-white rounded-control border border-brand/25 p-3">
                                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                                    <span className="text-sm font-semibold text-ink min-w-0 truncate">{t.name}</span>
                                                    <div className="flex gap-1.5 shrink-0">
                                                        <button type="button" onClick={() => deleteSavedText(t.id, t.name)} aria-label={tx("מחיקת התבנית")}
                                                            className="text-xs px-2 py-1 rounded-control text-ink-subtle hover:text-danger hover:bg-danger-soft">
                                                            <Trash2 className="w-3.5 h-3.5" aria-hidden />
                                                        </button>
                                                        <button type="button" onClick={() => appendTemplate(t.body)}
                                                            className="text-xs px-2.5 py-1 rounded-control border border-brand/25 text-brand-text hover:bg-brand-soft font-medium">
                                                            {tx("+ הוסף")}
                                                        </button>
                                                        <button type="button" onClick={() => { applyTemplate(t.body); if (!title) setTitle(t.name); }}
                                                            className="text-xs px-2.5 py-1 rounded-control bg-brand text-on-brand hover:bg-brand-hover font-medium">
                                                            {tx("החלף")}
                                                        </button>
                                                    </div>
                                                </div>
                                                <div className="text-xs text-ink-muted bg-surface-muted rounded-control px-3 py-2 whitespace-pre-wrap line-clamp-3">{t.body}</div>
                                            </div>
                                        ))}
                                        {BROADCAST_TEMPLATES.map(t => {
                                            const tmplBody = (autoSettings as any)[t.key] as string | null | undefined;
                                            if (!tmplBody) return null;
                                            return (
                                                <div key={t.key} className="bg-white rounded-control border border-brand/25 p-3">
                                                    <div className="flex items-center justify-between gap-2 mb-1.5">
                                                        <span className="text-sm font-semibold text-ink inline-flex items-center gap-1.5"><t.icon className="h-4 w-4 text-brand-text" aria-hidden />{t.label}</span>
                                                        <div className="flex gap-1.5 shrink-0">
                                                            <button type="button" onClick={() => appendTemplate(tmplBody)}
                                                                className="text-xs px-2.5 py-1 rounded-control border border-brand/25 text-brand-text hover:bg-brand-soft font-medium">
                                                                {tx("+ הוסף")}
                                                            </button>
                                                            <button type="button" onClick={() => applyTemplate(tmplBody)}
                                                                className="text-xs px-2.5 py-1 rounded-control bg-brand text-on-brand hover:bg-brand-hover font-medium">
                                                                {tx("החלף")}
                                                            </button>
                                                        </div>
                                                    </div>
                                                    <div className="text-xs text-ink-muted bg-surface-muted rounded-control px-3 py-2 whitespace-pre-wrap line-clamp-3 font-mono">
                                                        {tmplBody}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {savedTexts.length === 0 && BROADCAST_TEMPLATES.every(t => !(autoSettings as any)[t.key]) && (
                                            <div className="text-xs text-brand-text text-center py-2">
                                                {tx("לא הוגדרו טמפלטים — הגדר אותם בעמוד")} <a href="/message-templates" className="underline font-semibold">{tx("תבניות הודעות")}</a>
                                            </div>
                                        )}
                                    </div>
                                )}

                                <textarea
                                    ref={textareaRef}
                                    rows={5}
                                    placeholder={tx("כתוב את ההודעה שתשלח ללקוחות... השתמש ב-{client_name} להתאמה אישית")}
                                    value={body}
                                    onChange={e => setBody(e.target.value)}
                                    className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-line-strong resize-none"
                                />
                                <div className="flex items-center justify-between mt-0.5">
                                    <button type="button" onClick={saveAsTemplate} disabled={!body.trim()}
                                        className="text-xs font-semibold text-brand-text hover:text-brand-text disabled:opacity-40 inline-flex items-center gap-1">
                                        <Save className="w-3.5 h-3.5" aria-hidden /> {tx("שמור כתבנית")}
                                    </button>
                                    <span className="text-xs text-ink-subtle">{body.length}{tx(" תווים")}</span>
                                </div>

                                {/* Quick insert toolbar */}
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                    <span className="text-xs text-ink-subtle font-medium self-center me-1">{tx("הוסף:")}</span>
                                    <button type="button"
                                        onClick={() => insertAtCursor("{client_name}")}
                                        className="text-xs px-2.5 py-1 rounded-control bg-surface-muted text-ink-muted hover:bg-line font-mono">
                                        {"{client_name}"}
                                    </button>
                                    {plan.has("customer_club") && (
                                        <button type="button"
                                            onClick={() => insertAtCursor("{points_balance}")}
                                            title={tx("יתרת הנקודות של הלקוח במועדון")}
                                            className="text-xs px-2.5 py-1 rounded-control bg-surface-muted text-ink-muted hover:bg-line font-mono">
                                            {"{points_balance}"}
                                        </button>
                                    )}
                                    {clubJoinLink && plan.has("customer_club") && (
                                        <button type="button"
                                            onClick={() => insertAtCursor(tx("🌟 הצטרף למועדון הלקוחות שלנו:\n{0}", { 0: clubJoinLink }))}
                                            className="text-xs px-2.5 py-1 rounded-control bg-brand-soft text-brand-text border border-brand/25 hover:bg-brand-soft-strong font-medium">
                                            {tx("לינק מועדון")}
                                        </button>
                                    )}
                                    {giftCardShopLink && plan.has("gift_cards") && autoSettings.gift_card_sales_enabled !== false && (
                                        <button type="button"
                                            onClick={() => insertAtCursor(tx("🎁 גיפט קארד לך או למישהו שאתה אוהב:\n{0}", { 0: giftCardShopLink }))}
                                            className="text-xs px-2.5 py-1 rounded-control bg-brand-soft text-brand-text border border-brand/25 hover:bg-brand-soft-strong font-medium">
                                            {tx("לינק גיפט קארד")}
                                        </button>
                                    )}
                                    {autoSettings.bit_link && (
                                        <button type="button"
                                            onClick={() => insertAtCursor(tx("לתשלום ב-Bit: {0}", { 0: autoSettings.bit_link }))}
                                            className="text-xs px-2.5 py-1 rounded-control bg-warning-soft text-warning border border-warning/25 hover:bg-warning/15 font-medium">
                                            Bit
                                        </button>
                                    )}
                                    {autoSettings.paybox_link && (
                                        <button type="button"
                                            onClick={() => insertAtCursor(tx("לתשלום ב-PayBox: {0}", { 0: autoSettings.paybox_link }))}
                                            className="text-xs px-2.5 py-1 rounded-control bg-success-soft text-success border border-success/25 hover:bg-success/15 font-medium">
                                            PayBox
                                        </button>
                                    )}
                                    {autoSettings.studio_address && (
                                        <button type="button"
                                            onClick={() => insertAtCursor(`📍 ${autoSettings.studio_address}`)}
                                            className="text-xs px-2.5 py-1 rounded-control bg-brand-soft text-brand-text border border-brand/25 hover:bg-brand-soft-strong font-medium">
                                            {tx("כתובת")}
                                        </button>
                                    )}
                                    <button type="button"
                                        onClick={() => insertAtCursor("{optout_link}")}
                                        className="text-xs px-2.5 py-1 rounded-control bg-surface-muted text-ink-muted hover:bg-line font-mono">
                                        {"{optout_link}"}
                                    </button>
                                </div>

                                {/* Personalization hint */}
                                <div className="mt-2 text-xs text-ink-subtle bg-surface-muted rounded-control px-3 py-2 border border-line space-y-1">
                                    <div className="flex items-start gap-1.5"><Lightbulb className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden /><span><span className="font-mono text-ink-muted">{"{client_name}"}</span>{tx(" יוחלף אוטומטית בשם כל לקוח/ה בעת השליחה")}</span></div>
                                    <div className="flex items-start gap-1.5"><CreditCard className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden /><span><span className="font-mono text-ink-muted">{"{points_balance}"}</span>{tx(" יוחלף ביתרת הנקודות של כל לקוח/ה במועדון")}</span></div>
                                    <div>{tx("קוד קופון שכתוב בהודעה נרשם אצל כל מי שקיבל אותה — בקופה ובתשלום יופיע \"ללקוח יש קופון — להשתמש?\"")}</div>
                                    <div>{tx("שורת \"להסרה מרשימת התפוצה: [קישור]\" מתווספת אוטומטית בסוף כל הודעה — אפשר להשתמש ב-")}<span className="font-mono text-ink-muted">{"{optout_link}"}</span>{tx(" כדי לקבוע איפה היא תופיע בטקסט במקום זה")}</div>
                                </div>
                            </div>

                            {/* Media upload */}
                            <div>
                                <label className="block text-sm font-semibold text-ink mb-1.5">{tx("תמונה / סרטון (אופציונלי)")}</label>
                                {mediaPreview ? (
                                    <div className="relative w-fit">
                                        {mediaIsVideo ? (
                                            <video
                                                src={mediaPreview}
                                                className="h-40 rounded-control object-cover border border-line"
                                                controls
                                            />
                                        ) : (
                                            <img
                                                src={mediaPreview}
                                                alt={tx("תצוגה מקדימה")}
                                                className="h-40 rounded-control object-cover border border-line"
                                            />
                                        )}
                                        {uploading && (
                                            <div className="absolute inset-0 bg-white/70 flex items-center justify-center rounded-control">
                                                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-ink-subtle" />
                                            </div>
                                        )}
                                        {!uploading && (
                                            <button
                                                onClick={removeMedia}
                                                className="absolute top-1.5 start-1.5 bg-white/90 hover:bg-white text-ink-muted hover:text-danger rounded-full p-1 shadow transition"
                                                title={tx("הסר מדיה")}
                                            >
                                                ✕
                                            </button>
                                        )}
                                        {!uploading && mediaUrl && (
                                            <div className="text-xs text-success mt-1 font-medium">{tx("הקובץ הועלה בהצלחה")}</div>
                                        )}
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => fileInputRef.current?.click()}
                                        className="flex items-center gap-2 px-4 py-3 bg-surface-muted border-2 border-dashed border-line-strong rounded-control text-ink-muted text-sm hover:border-line-strong hover:bg-line/70 transition w-full justify-center"
                                    >
                                        <Paperclip className="shrink-0 h-5 w-5" aria-hidden />
                                        <span>{tx("לחץ להוספת תמונה או סרטון")}</span>
                                    </button>
                                )}
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    title={tx("העלה תמונה או סרטון")}
                                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/x-msvideo,video/3gpp,video/webm"
                                    onChange={handleMediaSelect}
                                    className="hidden"
                                />
                            </div>

                            {/* Test message */}
                            <div className="bg-surface-muted border border-line rounded-control p-4 space-y-2">
                                <div className="text-sm font-semibold text-ink">{tx("שלח הודעת בדיקה")}</div>
                                <div className="text-xs text-ink-subtle">{tx("שלח לעצמך כדי לראות איך ההודעה תיראה לפני השליחה הרשמית")}</div>
                                <div className="flex gap-2">
                                    <input
                                        type="tel"
                                        placeholder={tx("מספר טלפון לבדיקה...")}
                                        value={testPhone}
                                        onChange={e => { setTestPhone(e.target.value); setTestResult(null); }}
                                        className="flex-1 bg-white border border-line rounded-control px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-line-strong"
                                        dir="ltr"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleSendTest}
                                        disabled={sendingTest || uploading}
                                        className="px-4 py-2 bg-ink-muted text-white text-sm font-bold rounded-control hover:bg-ink/90 disabled:opacity-40 transition shrink-0"
                                    >
                                        {sendingTest ? tx("שולח...") : tx("שלח בדיקה")}
                                    </button>
                                </div>
                                {testResult && (
                                    <div className={`text-xs font-medium px-3 py-1.5 rounded-control ${testOk ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
                                        {testResult}
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-semibold text-ink mb-1.5">{tx("קהל יעד")}</label>
                                    <select
                                        title={tx("קהל יעד")}
                                        value={audience}
                                        onChange={e => setAudience(e.target.value)}
                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-line-strong"
                                    >
                                        <option value="all">{tx("כל הלקוחות")}</option>
                                        <option value="club">{tx("חברי מועדון בלבד")}</option>
                                        <option value="non_club">{tx("לא חברי מועדון")}</option>
                                        <option value="lapsed">{tx("לקוחות שלא חזרו חודשיים (ואין להם תור)")}</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold text-ink mb-1.5">{tx("תאריך ושעת שליחה")}</label>
                                    <PickerBox type="datetime" label={tx("תאריך ושעת שליחה")} value={scheduledAt} onChange={v => setScheduledAt(v)} className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-line-strong" />
                                    {blockShabbat && scheduledAt && new Date(scheduledAt).getDay() === 6 && (
                                        <div className="mt-2 flex items-start gap-2 bg-warning-soft border border-warning/25 rounded-control px-3 py-2.5">
                                            <Moon className="mt-0.5 shrink-0 h-5 w-5" aria-hidden />
                                            <div className="text-sm text-warning">
                                                <span className="font-bold">{tx("שים לב — התאריך שנבחר חל בשבת.")}</span>
                                                <br />
                                                <span>{tx("המערכת שלך מוגדרת לחסום שליחה בשבת — ההודעות ")}<span className="font-semibold">{tx("לא יישלחו")}</span>{tx(" עד יום ראשון. מומלץ לשנות את תאריך השליחה.")}</span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {error && (
                                <div className="text-sm text-danger bg-danger-soft rounded-control px-4 py-2">{error}</div>
                            )}

                            <div className="flex gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={handleCreate}
                                    disabled={saving || uploading}
                                    className="flex-1 py-3 bg-ink text-white text-sm font-bold rounded-control hover:bg-ink-muted disabled:opacity-40 transition"
                                >
                                    {saving ? tx("שומר...") : uploading ? tx("מעלה קובץ...") : tx("קבע תפוצה")}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setShowForm(false); resetForm(); }}
                                    className="px-5 py-3 text-sm font-semibold text-ink-muted border border-line rounded-control hover:bg-surface-muted transition"
                                >
                                    {tx("ביטול")}
                                </button>
                            </div>
                        </div>
                    )}

                    {loading ? (
                        <div className="flex justify-center py-12">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-ink-subtle" />
                        </div>
                    ) : (
                        <>
                            {/* Upcoming */}
                            {upcoming.length > 0 && (
                                <div className="bg-white rounded-card border border-line shadow-raised overflow-hidden">
                                    <div className="px-6 py-4 border-b border-line bg-brand-soft/50">
                                        <h2 className="font-bold text-ink">{tx("מתוזמנות (")}{upcoming.length})</h2>
                                    </div>
                                    <div className="divide-y divide-line">
                                        {upcoming.map(b => (
                                            <BroadcastRow
                                                key={b.id}
                                                b={b}
                                                onCancel={handleCancel}
                                                canceling={canceling === b.id}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )}

                            {upcoming.length === 0 && !showForm && (
                                <div className="text-center py-10 text-ink-subtle text-sm bg-white rounded-card border border-dashed border-line">
                                    {tx("אין תפוצות מתוזמנות — לחץ \"+ תפוצה חדשה\" כדי ליצור")}
                                </div>
                            )}

                            {/* History */}
                            {past.length > 0 && (
                                <div className="bg-white rounded-card border border-line shadow-raised overflow-hidden">
                                    <div className="px-6 py-4 border-b border-line bg-surface-muted/50">
                                        <h2 className="font-bold text-ink">{tx("היסטוריה (")}{past.length})</h2>
                                    </div>
                                    <div className="divide-y divide-line">
                                        {past.map(b => (
                                            <BroadcastRow key={b.id} b={b} onCancel={handleCancel} canceling={false} onDuplicate={handleDuplicate} />
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </AppShell>
        </RequireAuth>
    );
}

function BroadcastRow({ b, onCancel, canceling, onDuplicate }: { b: Broadcast; onCancel: (id: string) => void; canceling: boolean; onDuplicate?: (b: Broadcast) => void }) {
    const [expanded, setExpanded] = useState(false);
    const s = STATUS_LABELS[b.status] || { label: b.status, color: "bg-surface-muted text-ink-muted" };
    const dt = new Date(b.scheduled_at);
    const dateStr = dt.toLocaleDateString(intl(), { weekday: "short", day: "2-digit", month: "2-digit", year: "2-digit" });
    const timeStr = dt.toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" });
    const isVid = b.media_url ? /\.(mp4|mov|avi|3gp|webm)(\?|$)/i.test(b.media_url) : false;

    return (
        <div className="px-6 py-4">
            <div className="flex items-center gap-4">
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-ink">{b.title}</span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${s.color}`}>{s.label}</span>
                        <span className="text-xs text-ink-subtle bg-surface-muted px-2 py-0.5 rounded-full">{AUDIENCE_LABELS[b.audience] || b.audience}</span>
                        {b.media_url && (
                            <span className="text-xs text-brand-text bg-brand-soft px-2 py-0.5 rounded-full">{isVid ? tx("סרטון") : tx("תמונה")}</span>
                        )}
                    </div>
                    <div className="text-xs text-ink-subtle mt-1">
                        {dateStr} · {timeStr}
                        {b.status === "sent" && (
                            <span className="ms-2 text-success font-medium">{tx("נשלח ל-")}{b.sent_count}{tx(" נמענים")}</span>
                        )}
                        {b.status === "sent" && b.result && (b.result.booked > 0 ? (
                            <span className="ms-2 text-success font-bold">
                                · {b.result.booked === 1 ? tx("לקוח אחד קבע") : tx("{0} קבעו", { 0: b.result.booked })} {tx("תור אחרי ההודעה")}
                                {b.result.revenue > 0 && ` (₪${Math.round(b.result.revenue).toLocaleString(intl())})`}
                            </span>
                        ) : b.result.days >= 3 ? <span className="ms-2 text-ink-muted">{tx("· עוד אף אחד לא קבע תור אחרי ההודעה")}</span> : null)}
                        {b.status === "scheduled" && b.recipient_count > 0 && (
                            <span className="ms-2 text-brand-text font-medium">~{b.recipient_count}{tx(" נמענים מתוכננים")}</span>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setExpanded(v => !v)}
                        className="text-xs text-ink-subtle hover:text-ink-muted px-2 py-1 rounded-control hover:bg-surface-muted transition"
                    >
                        {expanded ? tx("הסתר ▲") : tx("הצג הודעה ▼")}
                    </button>
                    {b.status === "scheduled" && (
                        <button
                            type="button"
                            onClick={() => onCancel(b.id)}
                            disabled={canceling}
                            className="text-xs text-danger hover:text-danger px-2 py-1 rounded-control hover:bg-danger-soft transition disabled:opacity-50"
                        >
                            {canceling ? "..." : tx("בטל")}
                        </button>
                    )}
                    {b.status !== "scheduled" && onDuplicate && (
                        <button
                            type="button"
                            onClick={() => onDuplicate(b)}
                            className="text-xs text-brand-text hover:text-brand-text px-2 py-1 rounded-control hover:bg-brand-soft transition font-medium"
                        >
                            {tx("שכפל ושלח שוב")}
                        </button>
                    )}
                </div>
            </div>
            {expanded && (
                <div className="mt-3 space-y-2">
                    <div className="bg-surface-muted rounded-control px-4 py-3 text-sm text-ink whitespace-pre-wrap border border-line">
                        {b.body}
                    </div>
                    {b.media_url && (
                        isVid ? (
                            <video src={b.media_url} controls className="h-40 rounded-control border border-line object-cover" />
                        ) : (
                            <img src={b.media_url} alt={tx("מדיה")} className="h-40 rounded-control border border-line object-cover" />
                        )
                    )}
                </div>
            )}
        </div>
    );
}
