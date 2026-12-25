"use client";
// The superadmin's emergency stops (app/services/kill_switches.py — the commercial plan, phase 0, S05, 2026-12-25):
// stop the message queue, or only WhatsApp, at once and without a deploy; nothing is lost — the messages wait in the
// queue until the switch is back. One-time login codes are never stopped. Each flip is in the action log.
import { useEffect, useState } from "react";
import { OctagonX, Pause, Play } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";
import { tx, intl } from "@/lib/i18n";

interface KillSwitch { name: string; what: string; stopped: boolean; changed_at: string | null }

const TITLE: Record<string, string> = { messages: "כל ההודעות", whatsapp: "WhatsApp בלבד", billing: "חיוב אוטומטי של מנויים" };
// the billing switch stops charges, not sending — its own words
const ASK: Record<string, string> = { billing: "לעצור את החיוב האוטומטי? אף עסק לא יחויב עד שתחזיר." };
const DONE: Record<string, [string, string]> = { billing: ["החיוב האוטומטי נעצר", "החיוב האוטומטי חזר"] };

export default function KillSwitches() {
    const [rows, setRows] = useState<KillSwitch[] | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    useEffect(() => {
        apiFetch<KillSwitch[]>("/api/admin/kill-switches").then(setRows).catch(() => setRows([]));
    }, []);

    async function flip(s: KillSwitch) {
        const stop = !s.stopped;
        if (stop && !window.confirm(tx(ASK[s.name] || "לעצור את השליחה? ההודעות יחכו בתור ויישלחו כשתחזיר."))) return;
        setBusy(s.name);
        try {
            const next = await apiFetch<KillSwitch[]>(`/api/admin/kill-switches/${s.name}`, {
                method: "PUT", body: JSON.stringify({ stopped: stop }),
            });
            setRows(next);
            const [stopped, back] = DONE[s.name] || ["השליחה נעצרה", "השליחה חזרה"];
            toast.success(tx(stop ? stopped : back));
        } catch (e: unknown) {
            toast.error(e instanceof Error ? e.message : tx("לא נשמר — נסה שוב"));
        } finally {
            setBusy(null);
        }
    }

    const anyStopped = rows?.some(r => r.stopped);
    return (
        <div className={`border rounded-2xl p-6 space-y-4 ${anyStopped ? "bg-red-500/10 border-red-500/40" : "bg-white/5 border-white/10"}`}>
            <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-300"><OctagonX className="h-6 w-6" aria-hidden /></div>
                <div>
                    <h2 className="text-lg font-bold">{tx("מתגי עצירה")}</h2>
                    <p className="text-slate-400 text-sm mt-0.5">{tx("לתקלה: עוצרים מיד, בלי העלאה. שום הודעה לא הולכת לאיבוד — היא מחכה בתור. קודי כניסה לא נעצרים.")}</p>
                </div>
            </div>
            {rows === null ? (
                <p className="text-slate-400 text-sm">{tx("טוען…")}</p>
            ) : rows.length === 0 ? (
                <p className="text-slate-400 text-sm">{tx("לא נטען — נסה לרענן")}</p>
            ) : (
                <ul className="space-y-3">
                    {rows.map(s => (
                        <li key={s.name} className="flex items-center justify-between gap-4 bg-black/30 border border-white/10 rounded-xl p-4">
                            <div className="min-w-0">
                                <div className="flex items-center gap-2 font-bold">
                                    {tx(TITLE[s.name] || s.name)}
                                    <span className={`text-xs font-bold rounded-full px-2 py-0.5 ${s.stopped ? "bg-red-500/20 text-red-300" : "bg-emerald-500/15 text-emerald-300"}`}>
                                        {s.stopped ? tx("עצור") : tx("פעיל")}
                                    </span>
                                </div>
                                <p className="text-slate-400 text-xs mt-1">{tx(s.what)}</p>
                                {s.changed_at && (
                                    <p className="text-slate-500 text-xs mt-1">{tx("שונה לאחרונה:")} {new Date(s.changed_at).toLocaleString(intl(), { timeZone: "Asia/Jerusalem" })}</p>
                                )}
                            </div>
                            <button
                                type="button"
                                disabled={busy === s.name}
                                onClick={() => flip(s)}
                                className={`shrink-0 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition disabled:opacity-50 ${s.stopped ? "bg-emerald-500 text-black hover:bg-emerald-400" : "bg-red-500 text-white hover:bg-red-400"}`}
                            >
                                {s.stopped ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}
                                {s.stopped ? tx(s.name === "billing" ? "החזרה" : "החזרת השליחה") : tx("עצירה")}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
