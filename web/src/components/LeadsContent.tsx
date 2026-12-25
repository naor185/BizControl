"use client";
import { whatsappNumber } from "@/lib/format";
import { toast } from "@/lib/toast";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useTerms } from "@/lib/useTerms";

import { tx, intl } from "@/lib/i18n";
type Lead = {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    source: string;
    status: string;
    service_interest: string | null;
    notes: string | null;
    campaign_name: string | null;
    ad_id: string | null;
    created_at: string;
    updated_at: string;
    seen_at?: string | null;
    // Present when the lead came from an appointment request (BizFind / public booking page).
    booking_request?: {
        id: string;
        status: string;
        has_slot: boolean;
        requested_at_local: string | null;
        artist_name: string | null;
        service_name: string | null;
    } | null;
};

const STATUSES = [
    { key: "new",        label: tx("חדש"),       color: "bg-brand",   light: "bg-brand-soft text-brand-text",   ring: "ring-brand/25" },
    { key: "contacted",  label: tx("נוצר קשר"),  color: "bg-brand", light: "bg-brand-soft text-brand-text", ring: "ring-brand/25" },
    { key: "interested", label: tx("מעוניין"),   color: "bg-warning",  light: "bg-warning-soft text-warning",  ring: "ring-warning/25" },
    { key: "booked",     label: tx("קבע תור"),   color: "bg-success",light: "bg-success-soft text-success", ring: "ring-success/25" },
    { key: "lost",       label: tx("אבד"),       color: "bg-danger",    light: "bg-danger-soft text-danger",     ring: "ring-danger/25" },
];

const SOURCES = [
    { key: "manual",    label: tx("ידני"),      icon: "✏️", color: "text-ink-muted" },
    { key: "whatsapp",  label: "WhatsApp",  icon: "💬", color: "text-success" },
    { key: "instagram", label: "Instagram", icon: "📸", color: "text-brand-text" },
    { key: "facebook",  label: "Facebook",  icon: "👍", color: "text-brand-text" },
    { key: "tiktok",    label: "TikTok",    icon: "🎵", color: "text-ink" },
    { key: "google",    label: "Google",    icon: "🔍", color: "text-brand-text" },
    { key: "bizfind",   label: "BizFind",   icon: "🧭", color: "text-brand-text" },
];

const stOf  = (k: string) => STATUSES.find(s => s.key === k) ?? STATUSES[0];
// a lead's source by its key — the list and לוח בקרה's latest leads (components/dashboard/Widgets)
export const srcOf = (k: string) => SOURCES.find(s => s.key === k) ?? SOURCES[0];

function fmtTime(iso: string) {
    const d = new Date(iso);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000);
    if (diffDays === 0) return d.toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" });
    if (diffDays === 1) return tx("אתמול");
    if (diffDays < 7) return d.toLocaleDateString(intl(), { weekday: "short" });
    return d.toLocaleDateString(intl(), { day: "2-digit", month: "2-digit" });
}

function initials(name: string) {
    return name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
}

const AVATAR_COLORS = ["bg-brand","bg-brand","bg-success","bg-danger","bg-warning","bg-brand","bg-brand","bg-success"];
function avatarColor(id: string) { return AVATAR_COLORS[id.charCodeAt(0) % AVATAR_COLORS.length]; }

const EMPTY_FORM = { name: "", phone: "", email: "", source: "manual", service_interest: "", notes: "", campaign_name: "" };

// ── Analytics helpers ──────────────────────────────────────────────────────────
const PERIODS: { key: "week" | "month" | "2months" | "all"; label: string; days: number | null }[] = [
    { key: "week", label: tx("שבוע"), days: 7 },
    { key: "month", label: tx("חודש"), days: 30 },
    { key: "2months", label: tx("חודשיים"), days: 60 },
    { key: "all", label: tx("הכל"), days: null },
];

function AnalyticsTab({ leads: allLeads }: { leads: Lead[] }) {
    const [period, setPeriod] = useState<"week" | "month" | "2months" | "all">("month");
    const [now] = useState(() => Date.now());

    const leads = useMemo(() => {
        const days = PERIODS.find(p => p.key === period)?.days;
        if (!days) return allLeads;
        const cutoff = now - days * 86400000;
        return allLeads.filter(l => new Date(l.created_at).getTime() >= cutoff);
    }, [allLeads, period, now]);

    const daily = useMemo(() => {
        const map: Record<string, number> = {};
        leads.forEach(l => { const k = l.created_at.slice(0, 10); map[k] = (map[k] || 0) + 1; });
        return Object.entries(map).sort((a, b) => a[0].localeCompare(b[0]));
    }, [leads]);
    const maxDaily = Math.max(...daily.map(d => d[1]), 1);

    const bySource = useMemo(() => {
        const map: Record<string, { total: number; booked: number }> = {};
        leads.forEach(l => {
            if (!map[l.source]) map[l.source] = { total: 0, booked: 0 };
            map[l.source].total++;
            if (l.status === "booked") map[l.source].booked++;
        });
        return Object.entries(map).sort((a, b) => b[1].total - a[1].total);
    }, [leads]);

    const byCampaign = useMemo(() => {
        const map: Record<string, { total: number; booked: number }> = {};
        leads.filter(l => l.campaign_name).forEach(l => {
            const k = l.campaign_name!;
            if (!map[k]) map[k] = { total: 0, booked: 0 };
            map[k].total++;
            if (l.status === "booked") map[k].booked++;
        });
        return Object.entries(map).sort((a, b) => b[1].total - a[1].total);
    }, [leads]);

    const funnel = STATUSES.map(s => ({ ...s, count: leads.filter(l => l.status === s.key).length }));
    const maxFunnel = Math.max(...funnel.map(f => f.count), 1);
    const maxSource = Math.max(...bySource.map(s => s[1].total), 1);

    return (
        <div className="p-4 space-y-6 overflow-y-auto h-full">

            <div className="flex bg-surface-muted border border-line rounded-control overflow-hidden text-xs w-fit">
                {PERIODS.map(p => (
                    <button
                        key={p.key}
                        onClick={() => setPeriod(p.key)}
                        className={`px-3 py-1.5 font-semibold transition-colors ${period === p.key ? "bg-ink text-white" : "text-ink-muted hover:bg-line/70"}`}
                    >
                        {p.label}
                    </button>
                ))}
            </div>

            {/* Summary cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                    { label: tx("סה״כ לידים"), value: leads.length, icon: "🎯", color: "bg-brand-soft text-brand-text" },
                    { label: tx("קבעו תור"), value: leads.filter(l => l.status === "booked").length, icon: "✅", color: "bg-success-soft text-success" },
                    { label: tx("המרה"), value: leads.length ? Math.round(leads.filter(l => l.status === "booked").length / leads.length * 100) + "%" : "0%", icon: "📈", color: "bg-brand-soft text-brand-text" },
                    { label: tx("אבדו"), value: leads.filter(l => l.status === "lost").length, icon: "❌", color: "bg-danger-soft text-danger" },
                ].map(c => (
                    <div key={c.label} className={`rounded-card p-4 ${c.color} flex flex-col gap-1`}>
                        <span className="text-2xl">{c.icon}</span>
                        <span className="text-2xl font-black">{c.value}</span>
                        <span className="text-xs font-semibold opacity-70">{c.label}</span>
                    </div>
                ))}
            </div>

            {daily.length > 0 && (
                <div className="bg-white rounded-card border border-line shadow-raised p-5">
                    <h3 className="font-bold text-ink mb-4">{tx("לידים יומיים")}</h3>
                    <div className="flex items-end gap-1 h-24">
                        {daily.map(([date, count]) => (
                            <div key={date} className="flex-1 flex flex-col items-center justify-end h-full" title={`${new Date(date).toLocaleDateString(intl())} — ${count}`}>
                                <div className="w-full rounded-t" style={{ height: `${Math.max((count / maxDaily) * 88, 4)}px`, background: "var(--primary)" }} />
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Funnel */}
            <div className="bg-white rounded-card border border-line shadow-raised p-5">
                <h3 className="font-bold text-ink mb-4">{tx("משפך המרה")}</h3>
                <div className="space-y-2.5">
                    {funnel.map(f => (
                        <div key={f.key} className="flex items-center gap-3">
                            <span className="text-xs font-semibold text-ink-muted w-16 text-start">{f.label}</span>
                            <div className="flex-1 bg-surface-muted rounded-full h-6 overflow-hidden">
                                <div
                                    className={`h-full rounded-full flex items-center px-2 transition-all duration-500 ${f.color}`}
                                    style={{ width: `${Math.max((f.count / maxFunnel) * 100, f.count > 0 ? 8 : 0)}%` }}
                                >
                                    {f.count > 0 && <span className="text-white text-[10px] font-bold">{f.count}</span>}
                                </div>
                            </div>
                            <span className="text-xs font-bold text-ink-muted w-6 text-end">{f.count}</span>
                        </div>
                    ))}
                </div>
            </div>

            {/* By source */}
            <div className="bg-white rounded-card border border-line shadow-raised p-5">
                <h3 className="font-bold text-ink mb-4">{tx("לידים לפי מקור")}</h3>
                {bySource.length === 0 ? (
                    <p className="text-sm text-ink-subtle text-center py-4">{tx("אין נתונים")}</p>
                ) : (
                    <div className="space-y-3">
                        {bySource.map(([src, data]) => {
                            const s = srcOf(src);
                            const convPct = data.total > 0 ? Math.round(data.booked / data.total * 100) : 0;
                            return (
                                <div key={src}>
                                    <div className="flex items-center justify-between mb-1">
                                        <span className="text-xs font-semibold text-ink-muted">{s.icon} {s.label}</span>
                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] text-success font-semibold">{convPct}{tx("% המרה")}</span>
                                            <span className="text-xs font-bold text-ink">{data.total}</span>
                                        </div>
                                    </div>
                                    <div className="bg-surface-muted rounded-full h-3 overflow-hidden">
                                        <div
                                            className="h-full bg-brand rounded-full transition-all duration-500"
                                            style={{ width: `${(data.total / maxSource) * 100}%` }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* By campaign */}
            {byCampaign.length > 0 && (
                <div className="bg-white rounded-card border border-line shadow-raised p-5">
                    <h3 className="font-bold text-ink mb-4">{tx("ביצועי קמפיינים 📣")}</h3>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-xs text-ink-subtle border-b border-line">
                                    <th className="text-start pb-2 font-semibold">{tx("קמפיין")}</th>
                                    <th className="text-center pb-2 font-semibold">{tx("לידים")}</th>
                                    <th className="text-center pb-2 font-semibold">{tx("תורים")}</th>
                                    <th className="text-center pb-2 font-semibold">{tx("המרה")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {byCampaign.map(([name, data]) => (
                                    <tr key={name} className="border-b border-line hover:bg-surface-muted">
                                        <td className="py-2 font-medium text-ink max-w-[140px] truncate">{name}</td>
                                        <td className="py-2 text-center text-ink-muted">{data.total}</td>
                                        <td className="py-2 text-center text-success font-semibold">{data.booked}</td>
                                        <td className="py-2 text-center">
                                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${data.total > 0 && data.booked / data.total >= 0.3 ? "bg-success-soft text-success" : "bg-surface-muted text-ink-muted"}`}>
                                                {data.total > 0 ? Math.round(data.booked / data.total * 100) : 0}%
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function LeadsContent({ heightClass = "h-[560px]" }: { heightClass?: string }) {
    const router = useRouter();
    const terms = useTerms();   // the example comes from the business's field
    const [leads, setLeads]         = useState<Lead[]>([]);
    const [loading, setLoading]     = useState(true);
    const [selected, setSelected]   = useState<Lead | null>(null);
    const [reqBusy, setReqBusy]     = useState(false);
    const [tab, setTab]             = useState<"inbox" | "analytics">("inbox");
    const [search, setSearch]       = useState("");
    const [filterSrc, setFilterSrc] = useState("all");
    const [filterSt, setFilterSt]   = useState("all");
    const [modal, setModal]         = useState<{ mode: "create" | "edit"; lead?: Lead } | null>(null);
    const [form, setForm]           = useState({ ...EMPTY_FORM });
    const [saving, setSaving]       = useState(false);
    const [moving, setMoving]       = useState(false);
    const [converting, setConverting] = useState(false);
    const [noteText, setNoteText]   = useState("");
    const [addingNote, setAddingNote] = useState(false);
    const [showDetail, setShowDetail] = useState(false); // mobile toggle

    const load = useCallback(async () => {
        try {
            const data = await apiFetch<Lead[]>("/api/leads");
            setLeads(data.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()));
        } catch (e: any) {
            if (e?.message?.includes("401")) router.replace("/login");
        } finally { setLoading(false); }
    }, [router]);

    useEffect(() => { load(); }, [load]);
    // Tells the dashboard badges (sidebar / section header) that the list changed.
    useEffect(() => { window.dispatchEvent(new Event("leads-changed")); }, [leads]);

    const filtered = useMemo(() => leads.filter(l => {
        const matchSearch = !search || l.name.includes(search) || l.phone?.includes(search) || l.campaign_name?.includes(search);
        const matchSrc = filterSrc === "all" || l.source === filterSrc;
        const matchSt  = filterSt  === "all" || l.status === filterSt;
        return matchSearch && matchSrc && matchSt;
    }), [leads, search, filterSrc, filterSt]);

    const openCreate = () => { setForm({ ...EMPTY_FORM }); setModal({ mode: "create" }); };
    const openEdit = (lead: Lead) => {
        setForm({ name: lead.name, phone: lead.phone ?? "", email: lead.email ?? "", source: lead.source, service_interest: lead.service_interest ?? "", notes: lead.notes ?? "", campaign_name: lead.campaign_name ?? "" });
        setModal({ mode: "edit", lead });
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const body = { name: form.name.trim(), phone: form.phone.trim() || null, email: form.email.trim() || null, source: form.source, service_interest: form.service_interest.trim() || null, notes: form.notes.trim() || null, campaign_name: form.campaign_name.trim() || null };
            if (modal?.mode === "create") {
                const lead = await apiFetch<Lead>("/api/leads", { method: "POST", body: JSON.stringify(body) });
                setLeads(prev => [lead, ...prev]);
                setSelected(lead);
                setShowDetail(true);
            } else if (modal?.lead) {
                const updated = await apiFetch<Lead>(`/api/leads/${modal.lead.id}`, { method: "PATCH", body: JSON.stringify(body) });
                setLeads(prev => prev.map(l => l.id === updated.id ? updated : l));
                setSelected(updated);
            }
            setModal(null);
        } catch (e: any) { toast.error(e?.message || tx("שגיאה")); } finally { setSaving(false); }
    };

    // Opening a lead clears it from the "new" badges and its bell entry.
    const markSeen = (lead: Lead) => {
        if (lead.seen_at) return;
        apiFetch(`/api/leads/${lead.id}/seen`, { method: "POST" })
            .then(() => setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, seen_at: new Date().toISOString() } : l)))
            .catch(() => { /* badge just stays until the next successful open */ });
    };

    const refreshLead = async (id: string) => {
        const data = await apiFetch<Lead[]>("/api/leads");
        const sorted = data.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
        setLeads(sorted);
        setSelected(sorted.find(l => l.id === id) ?? null);
    };

    const handleApproveRequest = async (lead: Lead) => {
        if (!lead.booking_request) return;
        setReqBusy(true);
        try {
            await apiFetch(`/api/booking-requests/${lead.booking_request.id}/approve`, { method: "PATCH" });
            toast.success(tx("התור אושר ונוסף ליומן"));
            await refreshLead(lead.id);
        } catch (e: unknown) { toast.error(e instanceof Error ? e.message : tx("שגיאה באישור הבקשה")); } finally { setReqBusy(false); }
    };

    const handleRejectRequest = async (lead: Lead) => {
        if (!lead.booking_request) return;
        const reason = window.prompt(tx("סיבת הדחייה (לא חובה) — תישלח ללקוח בוואטסאפ"));
        if (reason === null) return;
        setReqBusy(true);
        try {
            await apiFetch(`/api/booking-requests/${lead.booking_request.id}/reject`, {
                method: "PATCH",
                body: JSON.stringify({ reason: reason.trim() || null }),
            });
            toast.success(tx("הבקשה נדחתה"));
            await refreshLead(lead.id);
        } catch (e: unknown) { toast.error(e instanceof Error ? e.message : tx("שגיאה בדחיית הבקשה")); } finally { setReqBusy(false); }
    };

    const handleMove = async (status: string) => {
        if (!selected || selected.status === status) return;
        setMoving(true);
        try {
            const updated = await apiFetch<Lead>(`/api/leads/${selected.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
            setLeads(prev => prev.map(l => l.id === updated.id ? updated : l));
            setSelected(updated);
        } catch (e: any) { toast.error(e?.message); } finally { setMoving(false); }
    };

    const handleDelete = async () => {
        if (!selected) return;
        if (!confirm(tx("למחוק את {0}?", { 0: selected.name }))) return;
        await apiFetch(`/api/leads/${selected.id}`, { method: "DELETE" });
        setLeads(prev => prev.filter(l => l.id !== selected.id));
        setSelected(null);
        setShowDetail(false);
    };

    const handleConvert = async () => {
        if (!selected) return;
        if (!confirm(tx("להמיר את {0} ללקוח?", { 0: selected.name }))) return;
        setConverting(true);
        try {
            const res = await apiFetch<{ client_id: string; created: boolean }>(`/api/leads/${selected.id}/convert`, { method: "POST" });
            await load();
            setSelected(null);
            setShowDetail(false);
            toast.error(res.created ? tx("לקוח חדש נוצר!") : tx("קושר ללקוח קיים."));
        } catch (e: any) { toast.error(e?.message); } finally { setConverting(false); }
    };

    const handleAddNote = async () => {
        if (!selected || !noteText.trim()) return;
        setAddingNote(true);
        try {
            const newNotes = selected.notes ? `${selected.notes}\n\n${new Date().toLocaleDateString(intl())} — ${noteText.trim()}` : `${new Date().toLocaleDateString(intl())} — ${noteText.trim()}`;
            const updated = await apiFetch<Lead>(`/api/leads/${selected.id}`, { method: "PATCH", body: JSON.stringify({ notes: newNotes }) });
            setLeads(prev => prev.map(l => l.id === updated.id ? updated : l));
            setSelected(updated);
            setNoteText("");
        } catch (e: any) { toast.error(e?.message); } finally { setAddingNote(false); }
    };

    if (loading) return (
        <div className="flex items-center justify-center h-64 text-ink-subtle">{tx("טוען...")}</div>
    );

    const DetailPanel = ({ lead }: { lead: Lead }) => {
        const st  = stOf(lead.status);
        const src = srcOf(lead.source);
        const noteLines = lead.notes ? lead.notes.split("\n\n").filter(Boolean) : [];
        return (
            <div className="flex flex-col h-full bg-[#f0f2f5]">
                {/* Detail header */}
                <div className="bg-white border-b border-line px-4 py-3 flex items-center gap-3 shadow-raised">
                    <button className="md:hidden text-ink-subtle hover:text-ink me-1" onClick={() => setShowDetail(false)}>
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                    </button>
                    <div className={`w-10 h-10 rounded-full ${avatarColor(lead.id)} flex items-center justify-center text-white font-bold text-sm flex-shrink-0`}>
                        {initials(lead.name)}
                    </div>
                    <div className="flex-1 min-w-0">
                        <h2 className="font-bold text-ink text-sm truncate">{lead.name}</h2>
                        <p className="text-xs text-ink-subtle">{src.icon} {src.label} · {lead.phone || lead.email || "—"}</p>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-1 rounded-full flex-shrink-0 ${st.light}`}>{st.label}</span>
                </div>

                {/* Campaign + info bar */}
                {(lead.campaign_name || lead.service_interest) && (
                    <div className="bg-white border-b border-line px-4 py-2 flex flex-wrap gap-2">
                        {lead.campaign_name && <span className="text-[11px] bg-brand-soft text-brand-text font-semibold px-2 py-0.5 rounded-full">📣 {lead.campaign_name}</span>}
                        {lead.service_interest && <span className="text-[11px] bg-brand-soft text-brand-text font-semibold px-2 py-0.5 rounded-full">🎨 {lead.service_interest}</span>}
                    </div>
                )}

                {/* Appointment request (BizFind / booking page) — approve or reject right here */}
                {lead.booking_request?.has_slot && (
                    <div className="bg-white border-b border-line px-4 py-3">
                        <div className="text-[11px] font-semibold text-ink-subtle mb-1">{tx("בקשת תור")}</div>
                        <div className="text-sm font-bold text-ink">
                            {lead.booking_request.requested_at_local}
                            {lead.booking_request.artist_name ? ` · ${lead.booking_request.artist_name}` : ""}
                            {lead.booking_request.service_name ? ` · ${lead.booking_request.service_name}` : ""}
                        </div>
                        {lead.booking_request.status === "pending" ? (
                            <div className="flex gap-2 mt-2">
                                <button onClick={() => handleApproveRequest(lead)} disabled={reqBusy}
                                    className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-ink text-white text-xs font-bold rounded-control hover:bg-ink-muted transition-colors disabled:opacity-50">
                                    <Check className="h-4 w-4" /> {tx("אשר תור")}
                                </button>
                                <button onClick={() => handleRejectRequest(lead)} disabled={reqBusy}
                                    className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-surface-muted text-ink-muted text-xs font-bold rounded-control hover:bg-line transition-colors disabled:opacity-50">
                                    <X className="h-4 w-4" /> {tx("דחה")}
                                </button>
                            </div>
                        ) : (
                            <div className="text-xs font-semibold text-ink-muted mt-1">
                                {lead.booking_request.status === "approved" ? tx("אושר ונקבע ביומן") : tx("הבקשה נדחתה")}
                            </div>
                        )}
                    </div>
                )}

                {/* Notes / chat area */}
                <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-2">
                    {noteLines.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full text-ink-subtle gap-2">
                            <span className="text-4xl">💬</span>
                            <span className="text-sm">{tx("אין הערות עדיין")}</span>
                        </div>
                    ) : noteLines.map((note, i) => (
                        <div key={i} className="flex justify-end">
                            <div className="bg-white rounded-card rounded-ss-sm shadow-raised px-4 py-2.5 max-w-[80%]">
                                <p className="text-sm text-ink whitespace-pre-wrap leading-relaxed">{note}</p>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Status row */}
                <div className="bg-white border-t border-line px-3 py-2 flex gap-1.5 overflow-x-auto">
                    {STATUSES.map(s => (
                        <button
                            key={s.key}
                            onClick={() => handleMove(s.key)}
                            disabled={moving}
                            className={`flex-shrink-0 text-[11px] font-bold px-3 py-1.5 rounded-full transition-all ${lead.status === s.key ? `${s.color} text-white shadow-raised` : "bg-surface-muted text-ink-muted hover:bg-line"}`}
                        >
                            {s.label}
                        </button>
                    ))}
                </div>

                {/* Contact buttons */}
                <div className="bg-white border-t border-line px-3 py-2 flex gap-2">
                    {lead.phone && (
                        <a href={`https://wa.me/${whatsappNumber(lead.phone)}`} target="_blank" rel="noreferrer"
                            className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-success-soft text-success text-xs font-bold rounded-control hover:bg-success/15 transition-colors">
                            💬 WhatsApp
                        </a>
                    )}
                    {lead.phone && (
                        <a href={`tel:${lead.phone}`}
                            className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-brand-soft text-brand-text text-xs font-bold rounded-control hover:bg-brand-soft-strong transition-colors">
                            {tx("📞 שיחה")}
                        </a>
                    )}
                    <button onClick={() => openEdit(lead)} className="px-3 py-2 bg-surface-muted text-ink-muted text-xs font-bold rounded-control hover:bg-line transition-colors">✏️</button>
                    <button onClick={handleConvert} disabled={converting} className="flex-1 py-2 bg-brand text-on-brand text-xs font-bold rounded-control hover:bg-brand-hover transition-colors disabled:opacity-50">
                        {converting ? "..." : tx("✅ המר")}
                    </button>
                    <button onClick={handleDelete} className="px-3 py-2 bg-danger-soft text-danger text-xs font-bold rounded-control hover:bg-danger/15 transition-colors">🗑</button>
                </div>

                {/* Note input */}
                <div className="bg-white border-t border-line px-3 py-2 flex gap-2 items-center">
                    <input
                        value={noteText}
                        onChange={e => setNoteText(e.target.value)}
                        onKeyDown={e => e.key === "Enter" && !e.shiftKey && handleAddNote()}
                        placeholder={tx("הוסף הערה...")}
                        className="flex-1 bg-surface-muted rounded-full px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-brand/25 text-start"
                    />
                    <button
                        onClick={handleAddNote}
                        disabled={addingNote || !noteText.trim()}
                        className="w-9 h-9 bg-brand rounded-full flex items-center justify-center text-on-brand disabled:opacity-40 hover:bg-brand-hover transition-colors flex-shrink-0"
                    >
                        <svg className="w-4 h-4 rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
                    </button>
                </div>
            </div>
        );
    };

    return (
        <>
                <div className={`flex flex-col ${heightClass}`}>

                    {/* Top tabs */}
                    <div className="bg-white border-b border-line flex items-center justify-between px-4 py-2 gap-3 flex-shrink-0">
                        <div className="flex gap-1 bg-surface-muted rounded-control p-1">
                            <button onClick={() => setTab("inbox")} className={`px-4 py-1.5 rounded-control text-sm font-semibold transition-all ${tab === "inbox" ? "bg-white shadow-raised text-brand-text" : "text-ink-muted hover:text-ink"}`}>
                                {tx("📥 אינבוקס")}
                            </button>
                            <button onClick={() => setTab("analytics")} className={`px-4 py-1.5 rounded-control text-sm font-semibold transition-all ${tab === "analytics" ? "bg-white shadow-raised text-brand-text" : "text-ink-muted hover:text-ink"}`}>
                                {tx("📊 אנליטיקס")}
                            </button>
                        </div>
                        <button onClick={openCreate} className="bg-brand text-on-brand text-sm font-bold px-4 py-2 rounded-control hover:bg-brand-hover transition-colors flex-shrink-0">
                            {tx("+ ליד")}
                        </button>
                    </div>

                    {tab === "analytics" ? (
                        <div className="flex-1 min-h-0 overflow-y-auto">
                            <AnalyticsTab leads={leads} />
                        </div>
                    ) : (
                        <div className="flex flex-1 overflow-hidden">

                            {/* LEFT — lead list */}
                            <div className={`flex flex-col w-full md:w-80 lg:w-96 flex-shrink-0 border-e border-line bg-white ${showDetail ? "hidden md:flex" : "flex"}`}>
                                {/* Search + filters */}
                                <div className="p-3 space-y-2 border-b border-line">
                                    <input
                                        value={search}
                                        onChange={e => setSearch(e.target.value)}
                                        placeholder={tx("חיפוש לידים...")}
                                        className="w-full bg-surface-muted rounded-control px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-brand/25 text-start"
                                    />
                                    <div className="flex gap-2 overflow-x-auto pb-0.5">
                                        <select value={filterSrc} onChange={e => setFilterSrc(e.target.value)} className="text-xs bg-surface-muted border border-line rounded-control px-2 py-1.5 outline-none flex-shrink-0">
                                            <option value="all">{tx("כל המקורות")}</option>
                                            {SOURCES.map(s => <option key={s.key} value={s.key}>{s.icon} {s.label}</option>)}
                                        </select>
                                        <select value={filterSt} onChange={e => setFilterSt(e.target.value)} className="text-xs bg-surface-muted border border-line rounded-control px-2 py-1.5 outline-none flex-shrink-0">
                                            <option value="all">{tx("כל הסטטוסים")}</option>
                                            {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                                        </select>
                                    </div>
                                </div>

                                {/* Lead list */}
                                <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-line">
                                    {filtered.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center py-16 text-ink-subtle gap-2">
                                            <span className="text-4xl">🎯</span>
                                            <span className="text-sm">{tx("אין לידים")}</span>
                                        </div>
                                    ) : filtered.map(lead => {
                                        const st  = stOf(lead.status);
                                        const src = srcOf(lead.source);
                                        const isSelected = selected?.id === lead.id;
                                        return (
                                            <div
                                                key={lead.id}
                                                onClick={() => { setSelected(lead); setShowDetail(true); markSeen(lead); }}
                                                className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors ${isSelected ? "bg-brand-soft" : "hover:bg-surface-muted"}`}
                                            >
                                                <div className={`w-11 h-11 rounded-full ${avatarColor(lead.id)} flex items-center justify-center text-white font-bold text-sm flex-shrink-0 relative`}>
                                                    {initials(lead.name)}
                                                    <span className={`absolute -bottom-0.5 -start-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${st.color}`} />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className={`text-sm text-ink truncate ${lead.seen_at ? "font-semibold" : "font-extrabold"}`}>
                                                            {!lead.seen_at && <span className="inline-block w-2 h-2 rounded-full me-1.5 align-middle" style={{ background: "var(--accent)" }} />}
                                                            {lead.name}
                                                        </span>
                                                        <span className="text-[10px] text-ink-subtle flex-shrink-0">{fmtTime(lead.updated_at)}</span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 mt-0.5">
                                                        <span className="text-xs">{src.icon}</span>
                                                        <span className="text-xs text-ink-subtle truncate">{lead.campaign_name || lead.service_interest || lead.phone || "—"}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* RIGHT — detail panel */}
                            <div className={`flex-1 min-w-0 ${showDetail ? "flex" : "hidden md:flex"} flex-col`}>
                                {selected ? (
                                    <DetailPanel key={selected.id} lead={selected} />
                                ) : (
                                    <div className="flex flex-col items-center justify-center h-full text-ink-subtle gap-3">
                                        <span className="text-6xl">💬</span>
                                        <span className="text-sm font-medium">{tx("בחר ליד לצפייה")}</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {/* Create / Edit modal */}
                {modal && (
                    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-ink/40 px-4" onClick={() => setModal(null)}>
                        <div className="bg-white rounded-t-dialog sm:rounded-dialog w-full sm:max-w-md p-6 pb-8 space-y-4 max-h-[90dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                            <div className="w-10 h-1 bg-line rounded-full mx-auto sm:hidden" />
                            <h2 className="text-base font-bold text-ink">{modal.mode === "create" ? tx("ליד חדש") : tx("עריכת ליד")}</h2>
                            <div className="space-y-3">
                                <div>
                                    <label className="text-xs text-ink-muted block mb-1">{tx("שם *")}</label>
                                    <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder={tx("שם הליד")} className="w-full border border-line rounded-control px-3 py-2.5 text-sm text-start focus:outline-none focus:ring-2 focus:ring-brand/25" />
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-xs text-ink-muted block mb-1">{tx("טלפון")}</label>
                                        <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="05X-XXXXXXX" dir="ltr" className="w-full border border-line rounded-control px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand/25" />
                                    </div>
                                    <div>
                                        <label className="text-xs text-ink-muted block mb-1">{tx("אימייל")}</label>
                                        <input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="email@..." dir="ltr" className="w-full border border-line rounded-control px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand/25" />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-xs text-ink-muted block mb-1">{tx("מקור")}</label>
                                        <select value={form.source} onChange={e => setForm(f => ({ ...f, source: e.target.value }))} className="w-full border border-line rounded-control px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand/25">
                                            {SOURCES.map(s => <option key={s.key} value={s.key}>{s.icon} {s.label}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="text-xs text-ink-muted block mb-1">{tx("שירות מבוקש")}</label>
                                        <input value={form.service_interest} onChange={e => setForm(f => ({ ...f, service_interest: e.target.value }))} placeholder={terms.example_service ? tx("לדוגמה: {0}", { 0: terms.example_service }) : tx("השירות שמעניין את הלקוח")} className="w-full border border-line rounded-control px-3 py-2.5 text-sm text-start focus:outline-none focus:ring-2 focus:ring-brand/25" />
                                    </div>
                                </div>
                                <div>
                                    <label className="text-xs text-ink-muted block mb-1">{tx("שם קמפיין / פרסום 📣")}</label>
                                    <input value={form.campaign_name} onChange={e => setForm(f => ({ ...f, campaign_name: e.target.value }))} placeholder={tx("למשל: פוסט אינסטגרם מאי, ממומן פייסבוק...")} className="w-full border border-line rounded-control px-3 py-2.5 text-sm text-start focus:outline-none focus:ring-2 focus:ring-brand/25" />
                                </div>
                                <div>
                                    <label className="text-xs text-ink-muted block mb-1">{tx("הערות")}</label>
                                    <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder={tx("מידע נוסף...")} rows={2} className="w-full border border-line rounded-control px-3 py-2.5 text-sm text-start resize-none focus:outline-none focus:ring-2 focus:ring-brand/25" />
                                </div>
                            </div>
                            <div className="flex gap-2 pt-1">
                                <button onClick={() => setModal(null)} className="flex-1 py-2.5 bg-surface-muted text-ink text-sm font-semibold rounded-control hover:bg-line transition-colors">{tx("ביטול")}</button>
                                <button onClick={handleSave} disabled={saving || !form.name.trim()} className="flex-1 py-2.5 bg-brand text-on-brand text-sm font-semibold rounded-control hover:bg-brand-hover transition-colors disabled:opacity-40">
                                    {saving ? tx("שומר...") : modal.mode === "create" ? tx("הוסף ליד") : tx("שמור")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
        </>
    );
}
