"use client";
import { Switch } from "@/components/ui/switch";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import { apiFetch } from "@/lib/api";

import { tx, intl } from "@/lib/i18n";
import { AlarmClock, CircleCheck, CircleX, CreditCard, Gift, Heart, MailOpen, PartyPopper, Receipt, RefreshCw, type LucideIcon } from "lucide-react";
interface StudioEmailSettings {
    reply_to_email?: string;
    business_signature?: string;
    email_confirmation_enabled?:     boolean;
    email_reminder_enabled?:         boolean;
    email_deposit_approved_enabled?: boolean;
    email_reschedule_enabled?:       boolean;
    email_cancel_enabled?:           boolean;
    email_post_payment_enabled?:     boolean;
    email_birthday_enabled?:         boolean;
    email_club_invite_enabled?:      boolean;
    email_receipt_enabled?:          boolean;
}

interface StudioStats {
    total: number;
    sent: number;
    failed: number;
    success_rate: number;
    by_template: { template_key: string; cnt: number }[];
}

interface Log {
    id: string;
    recipient_email: string;
    subject: string;
    template_key: string;
    status: string;
    sent_at: string;
    error_message?: string;
}

const TEMPLATE_LABELS: Record<string, string> = {
    appointment_confirmation: tx("אישור תור"),
    appointment_reminder:     tx("תזכורת תור"),
    appointment_cancelled:    tx("ביטול תור"),
    invoice_created:          tx("קבלה / חשבונית"),
    credit_note_created:      tx("זיכוי"),
    birthday_coupon:          tx("קופון יום הולדת"),
    password_reset:           tx("איפוס סיסמה"),
    welcome_email:            tx("ברכת שלום"),
    test_email:               tx("מייל בדיקה"),
};

export default function StudioEmailSettingsPage() {
    const [tab, setTab] = useState<"settings" | "logs" | "stats">("settings");
    const [settings, setSettings] = useState<StudioEmailSettings>({});
    const [stats, setStats] = useState<StudioStats | null>(null);
    const [logs, setLogs] = useState<Log[]>([]);
    const [logsTotal, setLogsTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    // History/stats are superadmin-only — a regular owner/admin no longer
    // sees send history or delivery stats for their own studio at all, not
    // just via a hidden tab (the backend now 403s these two endpoints for
    // anyone else too).
    const [isSuperadmin, setIsSuperadmin] = useState(false);

    useEffect(() => {
        apiFetch<StudioEmailSettings>("/api/email-center/studio")
            .then(s => setSettings(s))
            .finally(() => setLoading(false));
        apiFetch<{ role: string }>("/api/auth/me")
            .then(me => setIsSuperadmin(me.role === "superadmin"))
            .catch(() => {});
    }, []);

    useEffect(() => {
        if (!isSuperadmin) return;
        if (tab === "stats" && !stats) {
            apiFetch<StudioStats>("/api/email-center/studio/stats").then(setStats);
        }
        if (tab === "logs") {
            apiFetch<{ items: Log[]; total: number }>("/api/email-center/studio/logs?limit=50")
                .then(r => { setLogs(r.items); setLogsTotal(r.total); });
        }
    }, [tab, isSuperadmin]);

    const save = async () => {
        setSaving(true);
        try {
            await apiFetch("/api/email-center/studio", {
                method: "PUT",
                body: JSON.stringify(settings),
            });
            setSaved(true);
            setTimeout(() => setSaved(false), 2500);
        } finally {
            setSaving(false);
        }
    };

    return (
        <RequireAuth><AppShell title={tx("הגדרות מייל")}>
            {/* Tabs — history/stats only exist for superadmin, so a regular
                owner/admin gets straight to the settings content with no
                tab bar at all (nothing to switch between). */}
            {isSuperadmin && (
                <div className="flex gap-1 px-4 border-b border-line mb-5">
                    {[
                        { id: "settings", label: tx("הגדרות") },
                        { id: "logs",     label: tx("היסטוריה") },
                        { id: "stats",    label: tx("סטטיסטיקות") },
                    ].map(t => (
                        <button key={t.id} type="button" onClick={() => setTab(t.id as any)}
                            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${tab === t.id ? "border-ink-subtle text-ink" : "border-transparent text-ink-subtle hover:text-ink-muted"}`}>
                            {t.label}
                        </button>
                    ))}
                </div>
            )}

            <div className="px-4 max-w-lg space-y-5">

                {tab === "settings" && !loading && (
                    <>
                        {/* How it works */}
                        <div className="bg-brand-soft border border-brand/25 rounded-card p-4 text-sm text-brand-text">
                            <div className="font-bold mb-1">{tx("איך זה עובד?")}</div>
                            <div className="text-xs leading-relaxed">
                                {tx("כל המיילים יוצאים מתשתית BizControl.")}<br />
                                {tx("הלקוח רואה את")} <strong>{tx("שם העסק שלך")}</strong> {tx("ויכול להשיב ישירות אל כתובת ה-Reply-To שלך.")}
                            </div>
                            <div className="mt-2 font-mono text-xs bg-white rounded-control px-3 py-2 border border-brand/25">
                                <span className="text-ink-subtle">From:</span> {tx("{שם העסק}")} via BizControl<br />
                                <span className="text-ink-subtle">Reply-To:</span> {settings.reply_to_email || tx("כתובת שתגדיר")}
                            </div>
                        </div>

                        {/* Reply-To */}
                        <div>
                            <label className="block text-sm font-bold text-ink mb-1.5">
                                Reply-To Email
                            </label>
                            <p className="text-xs text-ink-subtle mb-2">{tx("כתובת שהלקוח יראה ויוכל להשיב אליה")}</p>
                            <input
                                value={settings.reply_to_email || ""}
                                onChange={e => setSettings(p => ({ ...p, reply_to_email: e.target.value }))}
                                type="email" dir="ltr"
                                placeholder="studio@example.com"
                                className="w-full border border-line rounded-control px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ink/10 font-mono"
                            />
                        </div>

                        {/* Signature */}
                        <div>
                            <label className="block text-sm font-bold text-ink mb-1.5">
                                {tx("חתימת עסק (אופציונלי)")}
                            </label>
                            <p className="text-xs text-ink-subtle mb-2">{tx("תופיע בתחתית כל מייל שנשלח מהעסק שלך")}</p>
                            <textarea
                                value={settings.business_signature || ""}
                                onChange={e => setSettings(p => ({ ...p, business_signature: e.target.value }))}
                                rows={5}
                                placeholder={tx("בברכה,\nנועם כהן\n\nטלפון: 050-0000000\nכתובת: רחוב הגפן 12, חיפה")}
                                className="w-full border border-line rounded-control px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-ink/10 resize-none"
                            />
                        </div>

                        {/* Email Toggles */}
                        <div>
                            <label className="block text-sm font-bold text-ink mb-1.5">
                                {tx("בקרת שליחת מיילים")}
                            </label>
                            <p className="text-xs text-ink-subtle mb-3">{tx("בחר אילו הודעות המערכת תשלח ללקוחות שלך במייל")}</p>
                            <div className="space-y-2">
                                {([
                                    { key: "email_confirmation_enabled",     icon: CircleCheck, label: tx("אישור תור"),              desc: tx("כשנקבע תור חדש") },
                                    { key: "email_reminder_enabled",         icon: AlarmClock, label: tx("תזכורות תור"),            desc: tx("יום לפני, 3 ימים, שבוע, ביום התור") },
                                    { key: "email_deposit_approved_enabled", icon: CreditCard, label: tx("אישור מקדמה"),           desc: tx("כשאתה מאשר קבלת מקדמה") },
                                    { key: "email_reschedule_enabled",       icon: RefreshCw, label: tx("שינוי מועד תור"),        desc: tx("כשתור מוזז לתאריך/שעה חדשים") },
                                    { key: "email_cancel_enabled",           icon: CircleX, label: tx("ביטול תור"),             desc: tx("כשתור מבוטל") },
                                    { key: "email_post_payment_enabled",     icon: Heart, label: tx("תודה אחרי תשלום"),      desc: tx("אחרי תשלום מלא, כולל טיפול אחרי") },
                                    { key: "email_birthday_enabled",         icon: PartyPopper, label: tx("הטבת יום הולדת"),        desc: tx("קופון לחודש ההולדת לחברי מועדון") },
                                    { key: "email_club_invite_enabled",      icon: Gift, label: tx("הזמנה למועדון לקוחות"), desc: tx("ללקוחות שאינם חברי מועדון אחרי ביקור") },
                                    { key: "email_receipt_enabled",          icon: Receipt, label: tx("קישור קבלה"),           desc: tx("אחרי כל תשלום — לינק לצפייה בקבלה") },
                                ] as { key: keyof StudioEmailSettings; icon: LucideIcon; label: string; desc: string }[]).map(t => (
                                    <div key={t.key} className="flex items-center justify-between bg-surface-muted rounded-control px-4 py-3 border border-line">
                                        <div className="flex items-center gap-3">
                                            <t.icon className="h-5 w-5 shrink-0 text-ink-subtle" aria-hidden />
                                            <div>
                                                <div className="text-sm font-semibold text-ink">{t.label}</div>
                                                <div className="text-xs text-ink-subtle">{t.desc}</div>
                                            </div>
                                        </div>
                                        <Switch checked={!!(settings[t.key] ?? true)} onChange={v => setSettings(p => ({ ...p, [t.key]: v }))}
                                            title={`${(settings[t.key] ?? true) ? tx("כבה") : tx("הפעל")} ${t.label}`} />
                                    </div>
                                ))}
                            </div>
                        </div>

                        <button type="button" onClick={save} disabled={saving}
                            className="w-full py-3 bg-ink text-white rounded-card font-bold text-sm hover:bg-ink-muted transition disabled:opacity-60">
                            {saved ? tx("✓ נשמר!") : saving ? tx("שומר...") : tx("שמור הגדרות")}
                        </button>
                    </>
                )}

                {tab === "logs" && (
                    <div>
                        <p className="text-xs text-ink-subtle mb-3">{tx("סה\"כ ")}{logsTotal}{tx(" מיילים")}</p>
                        {logs.length === 0 ? (
                            <div className="text-center py-12 text-ink-subtle">
                                <MailOpen className="mb-2 mx-auto text-ink-subtle shrink-0 h-10 w-10" aria-hidden />
                                <div>{tx("אין מיילים שנשלחו עדיין")}</div>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {logs.map(l => (
                                    <div key={l.id} className="bg-white rounded-control border border-line p-3.5">
                                        <div className="flex items-start justify-between gap-2 mb-1">
                                            <div className="text-xs font-mono text-ink-muted">{l.recipient_email}</div>
                                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex-shrink-0 ${l.status === "sent" ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
                                                {l.status === "sent" ? tx("✓ נשלח") : tx("✗ נכשל")}
                                            </span>
                                        </div>
                                        <div className="text-sm text-ink font-medium truncate">{l.subject}</div>
                                        <div className="flex items-center gap-2 mt-1">
                                            <span className="text-xs bg-surface-muted text-ink-muted px-2 py-0.5 rounded-full">
                                                {TEMPLATE_LABELS[l.template_key] || l.template_key}
                                            </span>
                                            <span className="text-xs text-ink-subtle">
                                                {new Date(l.sent_at).toLocaleString(intl())}
                                            </span>
                                        </div>
                                        {l.error_message && <div className="text-xs text-danger mt-1">{l.error_message}</div>}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {tab === "stats" && stats && (
                    <>
                        <div className="grid grid-cols-2 gap-3">
                            {[
                                { label: tx("סה\"כ מיילים"), value: stats.total },
                                { label: tx("נשלחו בהצלחה"), value: stats.sent, color: "text-success" },
                                { label: tx("נכשלו"),         value: stats.failed, color: "text-danger" },
                                { label: tx("אחוז הצלחה"),   value: `${stats.success_rate}%`, color: "text-brand-text" },
                            ].map(k => (
                                <div key={k.label} className="bg-white rounded-card p-4 text-center border border-line">
                                    <div className={`text-xl font-black ${k.color || "text-ink"}`}>{k.value}</div>
                                    <div className="text-xs text-ink-subtle">{k.label}</div>
                                </div>
                            ))}
                        </div>

                        <div className="bg-white rounded-card border border-line p-4">
                            <div className="font-bold text-sm text-ink mb-3">{tx("לפי סוג מייל")}</div>
                            {stats.by_template.map(r => (
                                <div key={r.template_key} className="flex justify-between items-center py-2 border-b border-line last:border-0 text-sm">
                                    <span className="text-ink">{TEMPLATE_LABELS[r.template_key] || r.template_key}</span>
                                    <span className="font-bold text-ink">{r.cnt}</span>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </div>
        </AppShell></RequireAuth>
    );
}
