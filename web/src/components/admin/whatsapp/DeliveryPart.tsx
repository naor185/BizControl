"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { intl, tx } from "@/lib/i18n";
import { box, input, numberName, PartProps, Pill, primary } from "./shared";
// "בדיקה ומסירה": a test message followed until it reaches the phone, and what happened to every message.

type Status = "accepted" | "sent" | "delivered" | "read" | "failed";
type Row = { id: string; label: string; phone_tail: string | null; is_test: boolean; status: Status; error_text: string | null; created_at: string; studio_name: string | null };
type Answer = { week: Partial<Record<Status, number>>; rows: Row[] };
const STATUS: Record<Status, { label: string; tone: "good" | "warn" | "bad" | "plain" }> = {
    accepted: { label: tx("Meta קיבלה"), tone: "plain" }, sent: { label: tx("יצאה"), tone: "warn" },
    delivered: { label: tx("הגיעה לטלפון"), tone: "good" }, read: { label: tx("נקראה"), tone: "good" }, failed: { label: tx("נכשלה"), tone: "bad" },
};

export default function DeliveryPart({ data, act, busy }: PartProps) {
    const [d, setD] = useState<Answer | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [filter, setFilter] = useState<Status | "">("");
    const [numberId, setNumberId] = useState(data.numbers[0]?.id ?? "");
    const [phone, setPhone] = useState("");
    const [pick, setPick] = useState("");
    const load = useCallback(() => {
        apiFetch<Answer>(`/api/admin/whatsapp/deliveries${filter ? `?status=${filter}` : ""}`).then(r => { setD(r); setErr(null); })
            .catch(e => setErr(e instanceof Error ? e.message : tx("הטעינה נכשלה")));
    }, [filter]);
    useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 5000); return () => clearInterval(t); }, [load]);

    const n = data.numbers.find(x => x.id === numberId) ?? data.numbers[0];
    const ready = n?.templates.filter(t => t.ready) ?? [];
    const chosen = ready.find(t => `${t.key}:${t.lang}` === pick) ?? ready[0];
    const send = async () => {
        if (!n || !chosen) return;
        await act("test", `/numbers/${n.id}/test`, "POST", { phone, template: chosen.key, lang: chosen.lang });
        load();
    };
    return (
        <div className="space-y-5">
            <section className={`${box} space-y-4`}>
                <div>
                    <h2 className="font-bold text-slate-900">{tx("הודעת בדיקה")}</h2>
                    <p className="text-sm text-slate-500 mt-1">{tx("נשלחת הודעה אמיתית עם פרטים לדוגמה. התוצאה ברשימה למטה מתעדכנת לבד עד שההודעה מגיעה לטלפון.")}</p>
                </div>
                {!n ? <p className="text-sm text-slate-500">{tx("קודם מחברים מספר.")}</p> : <>
                    <div className="grid sm:grid-cols-3 gap-4">
                        <label className="text-sm font-semibold text-slate-700">{tx("מהמספר")}<select value={n.id} onChange={e => setNumberId(e.target.value)} className={`${input} mt-1 font-normal`}>{data.numbers.map(x => <option key={x.id} value={x.id}>{numberName(x)}</option>)}</select></label>
                        <label className="text-sm font-semibold text-slate-700">{tx("תבנית")}<select value={chosen ? `${chosen.key}:${chosen.lang}` : ""} onChange={e => setPick(e.target.value)} className={`${input} mt-1 font-normal`}>{ready.length === 0 && <option value="">{tx("אין תבנית מאושרת")}</option>}{ready.map(t => <option key={t.key + t.lang} value={`${t.key}:${t.lang}`}>{tx(t.label)} · {t.lang === "he" ? tx("עברית") : tx("אנגלית")}</option>)}</select></label>
                        <label className="text-sm font-semibold text-slate-700">{tx("לטלפון")}<input type="tel" dir="ltr" value={phone} onChange={e => setPhone(e.target.value)} className={`${input} mt-1 font-normal`} /></label>
                    </div>
                    <button type="button" onClick={send} disabled={busy === "test" || !chosen || phone.replace(/\D/g, "").length < 9} className={primary}>{busy === "test" ? tx("שולח...") : tx("שליחת בדיקה")}</button>
                </>}
            </section>
            <section className={`${box} space-y-3`}>
                <h2 className="font-bold text-slate-900">{tx("מעקב מסירה")}</h2>
                <p className="text-sm text-slate-500">{tx("השבוע, בלי בדיקות:")} {(Object.keys(STATUS) as Status[]).map(s => `${STATUS[s].label} ${d?.week[s] ?? 0}`).join(" · ")}</p>
                <div className="flex gap-2 flex-wrap">{(["", ...Object.keys(STATUS)] as (Status | "")[]).map(s => <button key={s || "all"} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)} className={`px-3 py-1.5 rounded-full text-sm font-semibold border ${filter === s ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200"}`}>{s ? STATUS[s].label : tx("הכול")}</button>)}</div>
                {err && <p className="text-sm text-rose-600">{err}</p>}
                {!d ? !err && <p className="text-sm text-slate-500">{tx("טוען...")}</p> : d.rows.length === 0 ? <p className="text-sm text-slate-500">{tx("אין הודעות")}</p> : <ul className="divide-y divide-slate-100">
                    {d.rows.map(r => <li key={r.id} className="py-3 flex items-start justify-between gap-3 text-sm">
                        <div className="min-w-0"><div className="font-semibold text-slate-800">{tx(r.label)}{r.is_test && ` · ${tx("בדיקה")}`}</div>
                            <div className="text-slate-500">{r.studio_name ?? "BizControl"} · <span dir="ltr">•••{r.phone_tail}</span> · {new Date(r.created_at).toLocaleString(intl())}</div>
                            {r.error_text && <div className="text-xs text-rose-700 mt-1">{tx(r.error_text)}</div>}</div>
                        <Pill tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Pill></li>)}
                </ul>}
            </section>
        </div>
    );
}
