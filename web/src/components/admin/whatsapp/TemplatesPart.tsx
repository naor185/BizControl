"use client";

import { useState } from "react";
import { tx } from "@/lib/i18n";
import { box, numberName, PartProps, Pill, primary, Tpl } from "./shared";
// "תבניות": the wording Meta approves, per account — and what happens to each kind of message the businesses send.

const STATUS: Record<string, { label: string; tone: "good" | "warn" | "bad" | "plain" }> = {
    APPROVED: { label: tx("מאושרת"), tone: "good" }, PENDING: { label: tx("ממתינה לאישור"), tone: "warn" },
    REJECTED: { label: tx("נדחתה"), tone: "bad" }, PAUSED: { label: tx("מושהית"), tone: "bad" }, DISABLED: { label: tx("נחסמה"), tone: "bad" },
};
const state = (t: Pick<Tpl, "status" | "moved_to">) => t.moved_to ? { label: tx("Meta העבירה לקטגוריה {0}", { 0: t.moved_to }), tone: "bad" as const }
    : t.status ? STATUS[t.status] ?? { label: t.status, tone: "plain" as const } : { label: tx("לא נשלחה"), tone: "plain" as const };

export default function TemplatesPart({ data, act, busy }: PartProps) {
    const [id, setId] = useState(data.numbers[0]?.id ?? "");
    const [errors, setErrors] = useState<string[]>([]);
    const n = data.numbers.find(x => x.id === id) ?? data.numbers[0];
    const byEmail = data.coverage.filter(k => k.by_email).map(k => k.kind);
    const submit = async () => {
        if (!n || !confirm(tx("לשלוח ל-Meta לאישור את כל התבניות שחסרות בחשבון הזה?"))) return;
        const r = await act("templates", `/numbers/${n.id}/templates`, "POST") as { errors?: string[] } | null;
        setErrors(r?.errors ?? []);
    };
    return (
        <div className="space-y-5">
            <section className={`${box} space-y-4`}>
                <div>
                    <h2 className="font-bold text-slate-900">{tx("הנוסחים שלכם")}</h2>
                    <p className="text-sm text-slate-500 mt-1">{tx("ההודעות נשארות מילה במילה כמו שהן היום. Meta מאשרת את הנוסח, ומה שמשתנה מלקוח ללקוח מסומן כשדה. עד לאישור ההודעה ממשיכה לצאת דרך Green API.")}</p>
                </div>
                {!n ? <p className="text-sm text-slate-500">{tx("קודם מחברים מספר.")}</p> : <>
                    <div className="flex items-center gap-2 flex-wrap">
                        <select aria-label={tx("מספר")} value={n.id} onChange={e => { setId(e.target.value); setErrors([]); }} className="border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white max-w-full">
                            {data.numbers.map(x => <option key={x.id} value={x.id}>{numberName(x)}</option>)}
                        </select>
                        <button type="button" onClick={submit} disabled={busy === "templates" || [...n.templates, ...n.wordings].every(t => t.status)} className={primary}>{busy === "templates" ? tx("שולח...") : tx("שליחת החסרות לאישור")}</button>
                    </div>
                    {errors.length > 0 && <ul className="text-sm text-rose-700 bg-rose-50 rounded-xl px-3 py-2 space-y-1">{errors.map(e => <li key={e}>{e}</li>)}</ul>}
                    {n.wordings.length === 0 ? <p className="text-sm text-slate-500">{tx("אין עדיין הודעות שיוצאות מהמספר הזה.")}</p> : <ul className="divide-y divide-slate-100">
                        {n.wordings.map(w => { const s = state(w); return (
                            <li key={w.name} className="py-3 flex items-start justify-between gap-3">
                                <div className="min-w-0 text-sm"><div className="font-semibold text-slate-800">{tx(w.label)} <span className="font-normal text-slate-500 tabular-nums">({w.count})</span></div>
                                    <div dir="auto" className="text-slate-600 whitespace-pre-wrap break-words">{w.text}</div>
                                    {w.reason && <div className="text-xs text-rose-700 mt-1">{tx(w.reason)}</div>}</div>
                                <Pill tone={s.tone}>{s.label}</Pill>
                            </li>); })}
                    </ul>}
                    <details className="border-t border-slate-100 pt-3">
                        <summary className="cursor-pointer text-sm font-semibold text-slate-700">{tx("נוסחים כלליים: קוד אימות, בדיקה, וגיבוי למקרה ש-Green API כבוי והנוסח שלכם עוד לא אושר")}</summary>
                    <ul className="divide-y divide-slate-100">
                        {n.templates.map(t => { const s = state(t); return (
                            <li key={t.key + t.lang} className="py-3 flex items-start justify-between gap-3">
                                <div className="min-w-0 text-sm"><div className="font-semibold text-slate-800">{tx(t.label)} · {t.lang === "he" ? tx("עברית") : tx("אנגלית")}</div>
                                    <div dir="auto" className="text-slate-500">{t.text || tx("הנוסח של Meta לקוד אימות, עם כפתור העתקה")}</div>
                                    {t.reason && <div className="text-xs text-rose-700 mt-1">{t.reason}</div>}</div>
                                <Pill tone={s.tone}>{s.label}</Pill>
                            </li>); })}
                    </ul>
                    </details></>}
            </section>
            <section className={`${box} space-y-3`}>
                <div>
                    <h2 className="font-bold text-slate-900">{tx("מה העסקים שולחים בפועל")}</h2>
                    <p className="text-sm text-slate-500 mt-1">{tx("30 הימים האחרונים. הודעה שהנוסח שלה לא אושר יוצאת דרך Green API. אחרי שהוא כבוי היא יוצאת במייל, ואם ללקוח אין מייל היא לא נשלחת.")}</p>
                </div>
                {data.coverage.length === 0 ? <p className="text-sm text-slate-500">{tx("אין הודעות")}</p> : <ul className="divide-y divide-slate-100">
                    {data.coverage.map(k => (
                        <li key={k.kind} className="py-2.5 flex items-center justify-between gap-3 flex-wrap text-sm">
                            <span className="font-semibold text-slate-800">{tx(k.label)} <span className="font-normal text-slate-500 tabular-nums">({k.count})</span></span>
                            {k.kind === "broadcast" ? <Pill tone="plain">{tx("טקסט חד־פעמי — דרך Green API")}</Pill> : k.marketing ? <Pill tone="plain">{tx("שיווק — רק ממספר של העסק")}</Pill> : (
                                <label className="flex items-center gap-2 text-slate-700"><input type="checkbox" checked={k.by_email} disabled={busy === "email"}
                                    onChange={e => act("email", "/options", "PUT", { by_email: e.target.checked ? [...byEmail, k.kind] : byEmail.filter(x => x !== k.kind) })} />{tx("אם הנוסח לא יאושר, מאשר שתצא במייל אחרי הכיבוי")}</label>)}
                        </li>))}
                </ul>}
            </section>
        </div>
    );
}
