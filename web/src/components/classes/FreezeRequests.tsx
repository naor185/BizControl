"use client";

import { useEffect, useState } from "react";
import { PauseCircle, Check, X, Loader2, AlertTriangle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";
import { fullDate, shekels } from "@/lib/classes";

import { tx } from "@/lib/i18n";
// Freeze requests clients sent from BizFind (GET /api/classes/freeze-requests). Each is checked against the
// membership's rules as of now — the server says when one can no longer be approved. Approve = the freeze is
// made as if the staff made it (the client gets the usual message); reject = the client is told, with the
// reason when one is written. Shown only while requests wait.

export type FreezeRequest = {
    id: string; membership_id: string; client_name: string; client_phone: string | null; membership_name: string | null;
    from_on: string; until_on: string; days: number; note: string | null; created_at: string; fee_cents: number;
    problem: string | null;
};

export default function FreezeRequests({ onChanged }: { onChanged: () => void }) {
    const [rows, setRows] = useState<FreezeRequest[] | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [rejecting, setRejecting] = useState<string | null>(null);
    const [reason, setReason] = useState("");

    useEffect(() => {
        apiFetch<FreezeRequest[]>("/api/classes/freeze-requests").then(setRows).catch(() => setRows([]));
    }, []);

    const act = async (r: FreezeRequest, verb: "approve" | "reject") => {
        setBusy(r.id);
        try {
            setRows(await apiFetch<FreezeRequest[]>(`/api/classes/freeze-requests/${r.id}/${verb}`, {
                method: "POST", body: verb === "reject" ? JSON.stringify({ reason: reason.trim() || null }) : undefined,
            }));
            toast.success(verb === "approve" ? tx("המנוי של {0} הוקפא", { 0: r.client_name }) : tx("הבקשה של {0} נדחתה", { 0: r.client_name }));
            setRejecting(null);
            setReason("");
            onChanged();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("הפעולה נכשלה"));
        } finally {
            setBusy(null);
        }
    };

    if (!rows || rows.length === 0) return null;
    return (
        <section className="rounded-card border border-brand/25 bg-brand-soft/50 p-3 space-y-2" aria-labelledby="freeze-requests-title">
            <h3 id="freeze-requests-title" className="flex items-center gap-2 text-sm font-bold text-ink">
                <PauseCircle className="w-4 h-4 text-brand-text" aria-hidden />{tx(" בקשות הקפאה (")}{rows.length})
            </h3>
            <ul className="space-y-2">
                {rows.map(r => (
                    <li key={r.id} className="bg-white rounded-control border border-line p-3 space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-ink">{r.client_name}{r.membership_name ? ` · ${r.membership_name}` : ""}</p>
                                <p className="text-xs text-ink-muted mt-0.5">
                                    {tx("מ-")}{fullDate(r.from_on)}{tx(" עד ")}{fullDate(r.until_on)} · {r.days} {tx("ימים")}
                                    {r.fee_cents > 0 ? tx(" · דמי הקפאה {0}", { 0: shekels(r.fee_cents) }) : ""}
                                </p>
                                {r.note && <p className="text-xs text-ink-muted mt-1">{tx("״")}{r.note}{tx("״")}</p>}
                            </div>
                            {rejecting !== r.id && (
                                <div className="flex gap-2 shrink-0">
                                    <button type="button" disabled={busy !== null || !!r.problem} onClick={() => act(r, "approve")}
                                        className="inline-flex items-center gap-1 min-h-10 px-3 rounded-control bg-success hover:bg-success/90 text-white text-sm font-bold disabled:opacity-40">
                                        {busy === r.id ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Check className="w-4 h-4" aria-hidden />} {tx("לאשר")}
                                    </button>
                                    <button type="button" disabled={busy !== null} onClick={() => { setRejecting(r.id); setReason(""); }}
                                        className="inline-flex items-center gap-1 min-h-10 px-3 rounded-control border border-line text-ink text-sm font-semibold hover:border-line-strong">
                                        <X className="w-4 h-4" aria-hidden /> {tx("לדחות")}
                                    </button>
                                </div>
                            )}
                        </div>
                        {r.problem && (
                            <p className="flex items-start gap-1.5 text-xs text-warning bg-warning-soft rounded-control px-2 py-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden />
                                <span>{tx("אי אפשר לאשר כרגע: ")}{r.problem}</span>
                            </p>
                        )}
                        {rejecting === r.id && (
                            <div className="space-y-2">
                                <label htmlFor={`reject-${r.id}`} className="block text-xs font-semibold text-ink-muted">{tx("סיבה (תישלח ללקוח/ה, לא חובה)")}</label>
                                <input id={`reject-${r.id}`} value={reason} onChange={e => setReason(e.target.value)} maxLength={300}
                                    className="w-full rounded-control border border-line px-3 min-h-11 text-sm focus:outline-none focus:ring-2 focus:ring-brand-text"
                                    placeholder={tx("למשל: בחודש הראשון אין הקפאות")} />
                                <div className="flex gap-2">
                                    <button type="button" disabled={busy !== null} onClick={() => act(r, "reject")}
                                        className="min-h-10 px-4 rounded-control bg-danger hover:bg-danger/90 text-white text-sm font-bold disabled:opacity-40">
                                        {tx("לדחות את הבקשה")}
                                    </button>
                                    <button type="button" onClick={() => setRejecting(null)} className="min-h-10 px-3 text-sm text-ink-muted">{tx("חזרה")}</button>
                                </div>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}
