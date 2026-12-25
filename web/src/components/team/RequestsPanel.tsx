"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, Check, Plane, Stethoscope, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";

import { tx } from "@/lib/i18n";
// The "בקשות" tab of the workers center (app/services/staff_requests.py — the owner, 2026-10-19): swaps and time off
// waiting for a decision — approve (the schedule changes / the calendar is locked) or not, with a word to the worker —
// and the last month's decided ones.

export type StaffRequest = {
    id: string; kind: "swap" | "vacation" | "sick" | "other"; status: string; name: string; target_name: string;
    summary: string; note: string; decision_note: string; created_at: string | null; shifts_during?: string[];
};
type Lists = { waiting?: StaffRequest[]; recent?: StaffRequest[] };

export const STATUS: Record<string, { label: string; cls: string }> = {
    waiting_colleague: { label: tx("מחכה לתשובת העמית/ה"), cls: "bg-surface-muted text-ink-muted" },
    waiting_owner: { label: tx("מחכה לאישור"), cls: "bg-warning-soft text-warning" },
    approved: { label: tx("אושרה"), cls: "bg-success-soft text-success" },
    rejected: { label: tx("לא אושרה"), cls: "bg-danger-soft text-danger" },
    declined: { label: tx("העמית/ה לא הסכים/ה"), cls: "bg-danger-soft text-danger" },
    canceled: { label: tx("בוטלה"), cls: "bg-surface-muted text-ink-muted" },
};
export const KIND_ICON = { swap: ArrowLeftRight, vacation: Plane, sick: Stethoscope, other: Plane };

export default function RequestsPanel() {
    const [lists, setLists] = useState<Lists | null>(null);
    const [notes, setNotes] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState<string | null>(null);
    const load = useCallback(() => { apiFetch<Lists>("/api/requests").then(setLists).catch(() => setLists({ waiting: [], recent: [] })); }, []);
    useEffect(() => { load(); }, [load]);

    const decide = async (r: StaffRequest, approve: boolean) => {
        setBusy(r.id);
        try {
            await apiFetch(`/api/requests/${r.id}/decide`, { method: "POST", body: JSON.stringify({ approve, note: notes[r.id] || "" }) });
            toast.success(approve ? (r.kind === "swap" ? tx("אושר — הסידור עודכן") : tx("אושר — היומן ננעל באותם ימים")) : tx("נדחה — העובד/ת קיבל/ה הודעה"));
            load();
        } catch (e) { toast.error(e instanceof Error ? e.message : tx("הפעולה נכשלה")); }
        finally { setBusy(null); }
    };

    if (!lists) return <div className="h-40 bg-white/60 animate-pulse rounded-card" />;
    const waiting = lists.waiting ?? [];
    return (
        <div className="space-y-4">
            <section className="bg-white rounded-card border border-line/70 shadow-raised overflow-hidden">
                <h3 className="px-4 py-3 border-b border-line font-bold text-ink">{tx("מחכות לך (")}{waiting.filter(r => r.status === "waiting_owner").length})</h3>
                {waiting.length === 0 ? <p className="px-4 py-3 text-sm text-ink-muted">{tx("אין בקשות פתוחות.")}</p> : (
                    <ul className="divide-y divide-line">
                        {waiting.map(r => {
                            const Icon = KIND_ICON[r.kind];
                            return (
                                <li key={r.id} className="px-4 py-3 space-y-2">
                                    <div className="flex items-start gap-2">
                                        <Icon className="w-4 h-4 mt-1 text-ink-muted shrink-0" aria-hidden />
                                        <div className="flex-1 min-w-0">
                                            <div className="font-semibold text-ink">
                                                {r.name}{r.kind === "swap" && <> ← {r.target_name}</>}
                                                <span className={`ms-2 rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.label}</span>
                                            </div>
                                            <div className="text-sm text-ink-muted">{r.summary}</div>
                                            {r.note && <div className="text-xs text-ink-muted">&quot;{r.note}&quot;</div>}
                                            {r.shifts_during && r.shifts_during.length > 0 && (
                                                <div className="mt-1 text-xs text-warning bg-warning-soft rounded-control px-2 py-1">
                                                    {tx("יש לו/ה משמרות בימים האלה — כדאי להעביר אותן בסידור:")} {r.shifts_during.join(", ")}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    {r.status === "waiting_owner" && (
                                        <div className="flex flex-wrap items-center gap-2">
                                            <input value={notes[r.id] ?? ""} onChange={e => setNotes({ ...notes, [r.id]: e.target.value })} maxLength={300}
                                                placeholder={tx("מילה לעובד/ת (לא חובה)")} className="flex-1 min-w-[10rem] rounded-control border border-line px-2 py-1.5 text-sm" />
                                            <button type="button" disabled={busy === r.id} onClick={() => decide(r, true)}
                                                className="inline-flex items-center gap-1 min-h-10 px-3 rounded-control bg-success hover:bg-success/90 text-white text-sm font-bold disabled:opacity-50">
                                                <Check className="w-4 h-4" aria-hidden /> {tx("אישור")}
                                            </button>
                                            <button type="button" disabled={busy === r.id} onClick={() => decide(r, false)}
                                                className="inline-flex items-center gap-1 min-h-10 px-3 rounded-control border border-line text-sm font-semibold text-ink hover:bg-surface-muted disabled:opacity-50">
                                                <X className="w-4 h-4" aria-hidden /> {tx("לא מאשר/ת")}
                                            </button>
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
            {(lists.recent ?? []).length > 0 && (
                <section className="bg-white rounded-card border border-line/70 shadow-raised overflow-hidden">
                    <h3 className="px-4 py-3 border-b border-line font-bold text-ink">{tx("החודש האחרון")}</h3>
                    <ul className="divide-y divide-line">
                        {(lists.recent ?? []).map(r => (
                            <li key={r.id} className="px-4 py-2.5 text-sm flex flex-wrap items-center gap-2">
                                <b className="text-ink">{r.name}{r.kind === "swap" && <> ← {r.target_name}</>}</b>
                                <span className="text-ink-muted">{r.summary}</span>
                                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.label}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}
