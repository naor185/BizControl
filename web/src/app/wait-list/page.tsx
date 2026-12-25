"use client";
import { useState, useEffect, useCallback } from "react";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";
import { CircleCheck, Hourglass, Plus, Send, Trash2 } from "lucide-react";

import { tx } from "@/lib/i18n";
interface WaitEntry {
    id: string;
    client_name?: string;
    client_phone?: string;
    service_id?: string;
    notes?: string;
    status: string;
    notified_at?: string;
    created_at: string;
}

interface Service { id: string; name: string; color: string; }
interface Client { id: string; full_name: string; phone: string; }

export default function WaitListPage() {
    const [entries, setEntries] = useState<WaitEntry[]>([]);
    const [services, setServices] = useState<Service[]>([]);
    const [clients, setClients] = useState<Client[]>([]);
    const [loading, setLoading] = useState(true);
    const [showAdd, setShowAdd] = useState(false);
    const [form, setForm] = useState({ client_name: "", client_phone: "", service_id: "", notes: "" });
    const [saving, setSaving] = useState(false);
    const [notifying, setNotifying] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [e, s] = await Promise.all([
                apiFetch<WaitEntry[]>("/api/wait-list"),
                apiFetch<Service[]>("/api/services?active_only=true"),
            ]);
            setEntries(e);
            setServices(s);
        } catch { }
        finally { setLoading(false); }
    }, []);

    useEffect(() => { load(); }, [load]);

    const add = async () => {
        if (!form.client_name || !form.client_phone) { toast.error(tx("שם ומספר טלפון חובה")); return; }
        setSaving(true);
        try {
            await apiFetch("/api/wait-list", { method: "POST", body: JSON.stringify(form) });
            setForm({ client_name: "", client_phone: "", service_id: "", notes: "" });
            setShowAdd(false);
            load();
            toast.success(tx("נוסף לרשימת ההמתנה"));
        } catch (e: any) { toast.error(e.message); }
        finally { setSaving(false); }
    };

    const notify = async (id: string) => {
        setNotifying(id);
        try {
            await apiFetch(`/api/wait-list/${id}/notify`, { method: "POST" });
            load();
            toast.success(tx("הודעה נשלחה!"));
        } catch (e: any) { toast.error(e.message); }
        finally { setNotifying(null); }
    };

    const confirm = async (id: string) => {
        await apiFetch(`/api/wait-list/${id}/confirm`, { method: "POST" });
        load();
    };

    const remove = async (id: string) => {
        if (!confirm(tx("להסיר מהרשימה?"))) return;
        await apiFetch(`/api/wait-list/${id}`, { method: "DELETE" });
        load();
    };

    const getService = (id?: string) => services.find(s => s.id === id);

    // each state's look — the design system's status colours (BizControl 2.0; it was a dark violet page)
    const statusLook: Record<string, string> = {
        waiting:   "bg-warning-soft text-warning",
        notified:  "bg-brand-soft text-brand-text",
        confirmed: "bg-success-soft text-success",
        canceled:  "bg-surface-muted text-ink-muted",
    };
    const statusLabel: Record<string, string> = {
        waiting:   tx("ממתין"),
        notified:  tx("הודע"),
        confirmed: tx("אושר"),
        canceled:  tx("בוטל"),
    };

    return (
        <RequireAuth>
            <AppShell title={tx("רשימת המתנה")}>
                <div className="mx-auto max-w-4xl space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                            <h1 className="m-0 text-2xl font-extrabold text-ink">{tx("רשימת המתנה")}</h1>
                            <p className="mt-1 text-sm text-ink-muted">
                                {entries.length} {tx("ממתינים · מקבלים הודעה אוטומטית כשתור מתפנה")}
                            </p>
                        </div>
                        <button onClick={() => setShowAdd(!showAdd)} className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-brand px-5 font-bold text-on-brand transition hover:bg-brand-hover">
                            <Plus className="h-4 w-4" aria-hidden />{tx("הוסף לרשימה")}
                        </button>
                    </div>

                    {showAdd && (
                        <div className="rounded-card border border-line bg-surface p-5 shadow-raised">
                            <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label className={L_CLS}>{tx("שם לקוח *")}</label>
                                    <input value={form.client_name} onChange={e => setForm(f => ({ ...f, client_name: e.target.value }))} className={I_CLS} placeholder={tx("ישראל ישראלי")} />
                                </div>
                                <div>
                                    <label className={L_CLS}>{tx("טלפון *")}</label>
                                    <input value={form.client_phone} onChange={e => setForm(f => ({ ...f, client_phone: e.target.value }))} className={I_CLS} placeholder="050-0000000" />
                                </div>
                                <div>
                                    <label className={L_CLS}>{tx("שירות מבוקש")}</label>
                                    <select value={form.service_id} onChange={e => setForm(f => ({ ...f, service_id: e.target.value }))} className={I_CLS}>
                                        <option value="">{tx("כל שירות")}</option>
                                        {services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className={L_CLS}>{tx("הערות")}</label>
                                    <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className={I_CLS} placeholder={tx("גמישות בזמנים...")} />
                                </div>
                            </div>
                            <div className="flex justify-end gap-3">
                                <button onClick={() => setShowAdd(false)} className="min-h-11 rounded-control border border-line-strong bg-surface px-5 text-ink transition hover:bg-surface-muted">{tx("ביטול")}</button>
                                <button onClick={add} disabled={saving} className="min-h-11 rounded-control bg-brand px-5 font-semibold text-on-brand transition hover:bg-brand-hover disabled:opacity-50">
                                    {saving ? tx("שומר...") : tx("הוסף")}
                                </button>
                            </div>
                        </div>
                    )}

                    {loading ? (
                        <div className="py-16 text-center text-ink-subtle">{tx("טוען...")}</div>
                    ) : entries.length === 0 ? (
                        <div className="rounded-card border border-line bg-surface px-6 py-16 text-center">
                            <Hourglass className="mx-auto mb-4 h-12 w-12 text-ink-subtle" aria-hidden />
                            <div className="text-ink-muted">{tx("רשימת ההמתנה ריקה")}</div>
                            <div className="mt-1 text-sm text-ink-subtle">{tx("כשתור מבוטל — הלקוחות ברשימה מקבלים הודעה אוטומטית")}</div>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-3">
                            {entries.map(entry => {
                                const svc = getService(entry.service_id);
                                return (
                                    <div key={entry.id} className="flex flex-wrap items-center gap-4 rounded-card border border-line bg-surface px-5 py-4 shadow-raised">
                                        <div className="min-w-[200px] flex-1">
                                            <div className="mb-0.5 font-bold text-ink">{entry.client_name}</div>
                                            <div className="text-sm text-ink-muted" dir="ltr">{entry.client_phone}</div>
                                            {svc && <div className="mt-1"><span style={{ background: `${svc.color}22`, color: svc.color, fontSize: "0.75rem", padding: "0.15rem 0.5rem", borderRadius: 8 }}>{svc.name}</span></div>}
                                            {entry.notes && <div className="mt-1 text-xs text-ink-subtle">{entry.notes}</div>}
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className={`rounded-full px-3 py-0.5 text-xs font-semibold ${statusLook[entry.status] || statusLook.canceled}`}>
                                                {statusLabel[entry.status] || entry.status}
                                            </span>
                                            {entry.status === "waiting" && (
                                                <button onClick={() => notify(entry.id)} disabled={notifying === entry.id} className="inline-flex min-h-9 items-center gap-1 rounded-control bg-brand-soft px-3 text-sm font-semibold text-brand-text transition hover:bg-brand-soft-strong">
                                                    {notifying === entry.id ? "..." : <><Send className="h-3.5 w-3.5" aria-hidden />{tx("הודע")}</>}
                                                </button>
                                            )}
                                            {entry.status === "notified" && (
                                                <button onClick={() => confirm(entry.id)} className="inline-flex min-h-9 items-center gap-1 rounded-control bg-success-soft px-3 text-sm font-semibold text-success transition hover:bg-success/15">
                                                    <CircleCheck className="h-3.5 w-3.5" aria-hidden />{tx("אשר")}
                                                </button>
                                            )}
                                            <button onClick={() => remove(entry.id)} aria-label={tx("מחק")} className="inline-flex min-h-9 items-center rounded-control bg-danger-soft px-2.5 text-danger transition hover:bg-danger/15">
                                                <Trash2 className="h-4 w-4" aria-hidden />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </AppShell>
        </RequireAuth>
    );
}

const L_CLS = "mb-1.5 block text-sm font-semibold text-ink-muted";
const I_CLS = "w-full min-h-11 rounded-control border border-line-strong bg-surface px-3.5 text-base text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";
