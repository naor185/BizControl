"use client";
import { whatsappNumber } from "@/lib/format";
import { toast } from "@/lib/toast";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";

import { tx, intl } from "@/lib/i18n";
import { CalendarPlus, MessageCircle, Phone, PhoneIncoming, PhoneOutgoing } from "lucide-react";
type Call = {
    id: string;
    direction: "inbound" | "outbound";
    from_number: string;
    to_number: string;
    client_id: string | null;
    client_name: string | null;
    user_id: string | null;
    answered_by_name: string | null;
    started_at: string;
    ended_at: string | null;
    duration_seconds: number | null;
    status: "answered" | "missed" | "voicemail";
    recording_url: string | null;
    transcript: string | null;
    ai_summary: Record<string, unknown> | null;
    quoted_price_cents: number | null;
    notes: string | null;
    created_at: string;
};

const STATUS_META: Record<Call["status"], { label: string; color: string }> = {
    answered:  { label: tx("נענתה"),     color: "bg-success-soft text-success" },
    missed:    { label: tx("לא נענתה"),  color: "bg-danger-soft text-danger" },
    voicemail: { label: tx("תא קולי"),   color: "bg-warning-soft text-warning" },
};

const EMPTY_FORM = {
    direction: "inbound" as "inbound" | "outbound",
    phone: "",
    duration_minutes: "",
    status: "answered" as Call["status"],
    notes: "",
    quoted_price: "",
};

function fmtDuration(sec: number | null) {
    if (!sec) return "—";
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtTime(iso: string) {
    const d = new Date(iso);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000);
    const time = d.toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" });
    if (diffDays === 0) return time;
    if (diffDays === 1) return tx("אתמול · {0}", { 0: time });
    return `${d.toLocaleDateString(intl(), { day: "2-digit", month: "2-digit" })} · ${time}`;
}

function waLink(phone: string) {
    return `https://wa.me/${whatsappNumber(phone)}`;
}

export default function CallsPage() {
    const router = useRouter();
    const [calls, setCalls] = useState<Call[]>([]);
    const [loading, setLoading] = useState(true);
    const [directionFilter, setDirectionFilter] = useState<"" | "inbound" | "outbound">("");
    const [statusFilter, setStatusFilter] = useState<"" | Call["status"]>("");

    const [showLogModal, setShowLogModal] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [expandedId, setExpandedId] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (directionFilter) params.set("direction", directionFilter);
            if (statusFilter) params.set("status", statusFilter);
            const data = await apiFetch<Call[]>(`/api/calls?${params.toString()}`);
            setCalls(data);
        } catch {
            toast.error(tx("שגיאה בטעינת שיחות"));
        } finally {
            setLoading(false);
        }
    }, [directionFilter, statusFilter]);

    useEffect(() => { load(); }, [load]);

    const submitLog = async () => {
        if (!form.phone.trim()) { toast.error(tx("נדרש מספר טלפון")); return; }
        setSaving(true);
        try {
            await apiFetch("/api/calls", {
                method: "POST",
                body: JSON.stringify({
                    direction: form.direction,
                    phone: form.phone.trim(),
                    duration_seconds: form.duration_minutes ? Math.round(parseFloat(form.duration_minutes) * 60) : null,
                    status: form.status,
                    notes: form.notes.trim() || null,
                    quoted_price_cents: form.quoted_price ? Math.round(parseFloat(form.quoted_price) * 100) : null,
                }),
            });
            toast.success(tx("השיחה נרשמה"));
            setShowLogModal(false);
            setForm(EMPTY_FORM);
            load();
        } catch {
            toast.error(tx("שגיאה בשמירת השיחה"));
        } finally {
            setSaving(false);
        }
    };

    const createAppointment = async (call: Call) => {
        try {
            const res = await apiFetch<{ client_id: string }>(`/api/calls/${call.id}/create-appointment`, { method: "POST" });
            router.push(`/calendar?client=${res.client_id}`);
        } catch {
            toast.error(tx("שגיאה ביצירת תור"));
        }
    };

    return (
        <RequireAuth>
            <AppShell title={tx("שיחות")}>
                <div className="max-w-4xl mx-auto space-y-4">
                    {/* Filters + new log button */}
                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            value={directionFilter}
                            onChange={e => setDirectionFilter(e.target.value as typeof directionFilter)}
                            className="border border-line rounded-control px-3 py-2 text-sm bg-white"
                        >
                            <option value="">{tx("כל הכיוונים")}</option>
                            <option value="inbound">{tx("נכנסות")}</option>
                            <option value="outbound">{tx("יוצאות")}</option>
                        </select>
                        <select
                            value={statusFilter}
                            onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
                            className="border border-line rounded-control px-3 py-2 text-sm bg-white"
                        >
                            <option value="">{tx("כל הסטטוסים")}</option>
                            <option value="answered">{tx("נענתה")}</option>
                            <option value="missed">{tx("לא נענתה")}</option>
                            <option value="voicemail">{tx("תא קולי")}</option>
                        </select>
                        <div className="flex-1" />
                        <button
                            onClick={() => setShowLogModal(true)}
                            className="bg-ink text-white rounded-control px-4 py-2 text-sm font-semibold hover:bg-ink/90 transition-colors"
                        >
                            {tx("+ לוג שיחה")}
                        </button>
                    </div>

                    {/* List */}
                    {loading ? (
                        <div className="text-center text-ink-subtle py-12">{tx("טוען...")}</div>
                    ) : calls.length === 0 ? (
                        <div className="text-center text-ink-subtle py-16 bg-white rounded-card border border-line">
                            <Phone className="mb-2 mx-auto text-ink-subtle shrink-0 h-8 w-8" aria-hidden />
                            {tx("אין שיחות רשומות עדיין")}
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {calls.map(call => {
                                const meta = STATUS_META[call.status];
                                const phone = call.direction === "inbound" ? call.from_number : call.to_number;
                                const hasExtra = !!(call.recording_url || call.transcript || call.ai_summary);
                                const expanded = expandedId === call.id;
                                const summary = call.ai_summary as Record<string, unknown> | null;
                                return (
                                    <div key={call.id} className="bg-white rounded-card border border-line p-4">
                                        <div className="flex items-center gap-3">
                                            {call.direction === "inbound" ? <PhoneIncoming className="h-5 w-5 shrink-0 text-success" aria-label={tx("נכנסת")} /> : <PhoneOutgoing className="h-5 w-5 shrink-0 text-brand-text" aria-label={tx("יוצאת")} />}
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-semibold text-ink">
                                                        {call.client_name || phone}
                                                    </span>
                                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${meta.color}`}>
                                                        {meta.label}
                                                    </span>
                                                    {!call.client_id && (
                                                        <span className="text-xs text-ink-subtle">{tx("לקוח לא מזוהה")}</span>
                                                    )}
                                                </div>
                                                <div className="text-xs text-ink-subtle mt-0.5">
                                                    {fmtTime(call.started_at)} · {fmtDuration(call.duration_seconds)}
                                                    {call.answered_by_name ? ` · ${call.answered_by_name}` : ""}
                                                    {call.quoted_price_cents ? tx(" · הוצע ₪{0}", { 0: (call.quoted_price_cents / 100).toFixed(0) }) : ""}
                                                </div>
                                                {call.notes && (
                                                    <div className="text-sm text-ink-muted mt-1 truncate">{call.notes}</div>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <a
                                                    href={waLink(phone)}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="w-8 h-8 flex items-center justify-center rounded-control hover:bg-success-soft text-success"
                                                    title={tx("שלח וואטסאפ")} aria-label={tx("שלח וואטסאפ")}
                                                >
                                                    <MessageCircle className="h-4 w-4" aria-hidden />
                                                </a>
                                                <button
                                                    onClick={() => createAppointment(call)}
                                                    className="w-8 h-8 flex items-center justify-center rounded-control hover:bg-brand-soft text-brand-text"
                                                    title={tx("צור תור")} aria-label={tx("צור תור")}
                                                >
                                                    <CalendarPlus className="h-4 w-4" aria-hidden />
                                                </button>
                                                {hasExtra && (
                                                    <button
                                                        onClick={() => setExpandedId(expanded ? null : call.id)}
                                                        className="w-8 h-8 flex items-center justify-center rounded-control hover:bg-line/70 text-ink-muted"
                                                        title={tx("הקלטה, תמלול וסיכום AI")}
                                                    >
                                                        {expanded ? "▲" : "▼"}
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {expanded && hasExtra && (
                                            <div className="mt-3 pt-3 border-t border-line space-y-3">
                                                {call.recording_url && (
                                                    <audio controls src={call.recording_url} className="w-full h-9" />
                                                )}
                                                {summary && (
                                                    <div className="bg-brand-soft border border-brand/25 rounded-control p-3 text-sm space-y-1">
                                                        <div className="font-semibold text-brand-text mb-1">{tx("סיכום AI")}</div>
                                                        {typeof summary.intent === "string" && <div><b>{tx("ביקש:")}</b> {summary.intent}</div>}
                                                        {typeof summary.offered === "string" && <div><b>{tx("הוצע:")}</b> {summary.offered}</div>}
                                                        {typeof summary.quoted_price_ils === "number" && <div><b>{tx("מחיר שהוצע:")}</b> ₪{summary.quoted_price_ils}</div>}
                                                        {typeof summary.objections === "string" && summary.objections && <div><b>{tx("התנגדויות:")}</b> {summary.objections}</div>}
                                                        {typeof summary.closing_likelihood === "string" && <div><b>{tx("סיכוי לסגירה:")}</b> {summary.closing_likelihood}</div>}
                                                        {typeof summary.next_step === "string" && <div><b>{tx("המלצה להמשך:")}</b> {summary.next_step}</div>}
                                                    </div>
                                                )}
                                                {call.transcript && (
                                                    <details className="text-sm text-ink-muted">
                                                        <summary className="cursor-pointer font-medium text-ink">{tx("תמלול מלא")}</summary>
                                                        <p className="mt-2 whitespace-pre-wrap leading-relaxed">{call.transcript}</p>
                                                    </details>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {showLogModal && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4">
                        <div className="bg-white rounded-card shadow-overlay w-full max-w-md p-6 space-y-4">
                            <h2 className="text-lg font-bold text-ink">{tx("לוג שיחה")}</h2>

                            <div className="flex gap-2">
                                {(["inbound", "outbound"] as const).map(d => (
                                    <button
                                        key={d}
                                        onClick={() => setForm(f => ({ ...f, direction: d }))}
                                        className={`flex-1 py-2 rounded-control text-sm font-semibold border transition-colors ${
                                            form.direction === d
                                                ? "bg-ink text-white border-ink-subtle"
                                                : "bg-white text-ink-muted border-line"
                                        }`}
                                    >
                                        {d === "inbound" ? tx("נכנסת") : tx("יוצאת")}
                                    </button>
                                ))}
                            </div>

                            <div>
                                <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("מספר טלפון")}</label>
                                <input
                                    value={form.phone}
                                    onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                                    placeholder="050-0000000"
                                    className="w-full border border-line rounded-control px-3 py-2 text-sm"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("משך (דקות)")}</label>
                                    <input
                                        type="number"
                                        value={form.duration_minutes}
                                        onChange={e => setForm(f => ({ ...f, duration_minutes: e.target.value }))}
                                        placeholder="5"
                                        className="w-full border border-line rounded-control px-3 py-2 text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("סטטוס")}</label>
                                    <select
                                        value={form.status}
                                        onChange={e => setForm(f => ({ ...f, status: e.target.value as Call["status"] }))}
                                        className="w-full border border-line rounded-control px-3 py-2 text-sm"
                                    >
                                        <option value="answered">{tx("נענתה")}</option>
                                        <option value="missed">{tx("לא נענתה")}</option>
                                        <option value="voicemail">{tx("תא קולי")}</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("מחיר שהוצע (₪, אופציונלי)")}</label>
                                <input
                                    type="number"
                                    value={form.quoted_price}
                                    onChange={e => setForm(f => ({ ...f, quoted_price: e.target.value }))}
                                    placeholder="500"
                                    className="w-full border border-line rounded-control px-3 py-2 text-sm"
                                />
                            </div>

                            <div>
                                <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("הערות")}</label>
                                <textarea
                                    value={form.notes}
                                    onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                                    rows={3}
                                    placeholder={tx("מה הלקוח ביקש, מה סוכם...")}
                                    className="w-full border border-line rounded-control px-3 py-2 text-sm resize-none"
                                />
                            </div>

                            <div className="flex gap-2 pt-2">
                                <button
                                    onClick={() => { setShowLogModal(false); setForm(EMPTY_FORM); }}
                                    className="flex-1 py-2.5 rounded-control border border-line text-ink-muted text-sm font-semibold"
                                >
                                    {tx("ביטול")}
                                </button>
                                <button
                                    onClick={submitLog}
                                    disabled={saving}
                                    className="flex-1 py-2.5 rounded-control bg-ink text-white text-sm font-semibold disabled:opacity-50"
                                >
                                    {saving ? tx("שומר...") : tx("שמור שיחה")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </AppShell>
        </RequireAuth>
    );
}
