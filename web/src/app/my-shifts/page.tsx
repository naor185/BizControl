"use client";

import PickerBox from "@/components/ui/picker-box";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, CalendarClock, Check, Lock, Plane, X } from "lucide-react";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import { STATUS, type StaffRequest } from "@/components/team/RequestsPanel";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";

import { tx, intl } from "@/lib/i18n";
// A worker's own screen for the shift schedule (app/services/schedule.py — the owner, 2026-10-19): their shifts this week
// and next (once published) — each can be offered to a colleague (a swap — services/staff_requests); their constraints
// for next week until the deadline; asking for time off; a colleague's swap asked of them; their own requests.

type Shift = { id: string; date: string; start: string; end: string; note: string };
type Constraint = { date: string; kind: "off" | "morning" | "evening"; note: string };
type Week = { week_start: string; published_at: string | null; deadline: string; can_send: boolean; shifts: Shift[]; constraints: Constraint[] };
type Colleague = { id: string; name: string; shifts: { id: string; words: string }[] };
type Lists = { mine: StaffRequest[]; to_me: StaffRequest[] };

const DAYS = [tx("ראשון"), tx("שני"), tx("שלישי"), tx("רביעי"), tx("חמישי"), tx("שישי"), tx("שבת")];
const CHOICES: { kind: "" | Constraint["kind"]; label: string }[] = [
    { kind: "", label: tx("יכול/ה") }, { kind: "off", label: tx("לא יכול/ה") }, { kind: "morning", label: tx("רק בוקר") }, { kind: "evening", label: tx("רק ערב") },
];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return ymd(d); };
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const thisSunday = () => { const d = new Date(); d.setDate(d.getDate() - d.getDay()); return ymd(d); };
const card = "bg-white rounded-card border border-line/70 shadow-raised overflow-hidden";
const errText = (e: unknown) => (e instanceof Error ? e.message : tx("הפעולה נכשלה"));

function SwapForm({ shift, onDone }: { shift: Shift; onDone: () => void }) {
    const [list, setList] = useState<Colleague[] | null>(null);
    const [who, setWho] = useState("");
    const [trade, setTrade] = useState("");
    const [note, setNote] = useState("");
    useEffect(() => {
        apiFetch<Colleague[]>(`/api/requests/colleagues?shift_id=${shift.id}`).then(l => { setList(l); setWho(l[0]?.id ?? ""); })
            .catch(e => { toast.error(errText(e)); onDone(); });
    }, [shift.id, onDone]);
    const send = async () => {
        try {
            await apiFetch("/api/requests/swap", { method: "POST", body: JSON.stringify({ shift_id: shift.id, target_user_id: who, target_shift_id: trade || null, note }) });
            toast.success(tx("הבקשה נשלחה לעמית/ה — אחרי שיסכים/תסכים, בעל העסק מאשר"));
            onDone();
        } catch (e) { toast.error(errText(e)); }
    };
    if (!list) return <p className="px-4 pb-3 text-sm text-ink-muted">{tx("טוען…")}</p>;
    const theirs = list.find(c => c.id === who)?.shifts ?? [];
    return (
        <div className="mx-4 mb-3 rounded-control border border-brand/25 bg-brand-soft/40 p-3 space-y-2">
            <label className="block text-xs text-ink-muted">{tx("מי ייקח/תיקח את המשמרת")}
                <select value={who} onChange={e => { setWho(e.target.value); setTrade(""); }} className="mt-0.5 w-full rounded-control border border-line bg-white px-2 py-2 text-sm">
                    {list.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
            </label>
            {theirs.length > 0 && (
                <label className="block text-xs text-ink-muted">{tx("בתמורה למשמרת שלו/ה (לא חובה)")}
                    <select value={trade} onChange={e => setTrade(e.target.value)} className="mt-0.5 w-full rounded-control border border-line bg-white px-2 py-2 text-sm">
                        <option value="">{tx("בלי — רק מחליף/ה אותי")}</option>
                        {theirs.map(s => <option key={s.id} value={s.id}>{s.words}</option>)}
                    </select>
                </label>
            )}
            <input value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder={tx("סיבה (לא חובה)")} className="w-full rounded-control border border-line bg-white px-2 py-1.5 text-sm" />
            <div className="flex gap-2">
                <button type="button" onClick={send} disabled={!who} className="flex-1 min-h-10 rounded-control bg-brand hover:bg-brand-hover text-on-brand text-sm font-bold disabled:opacity-50">{tx("שליחת הבקשה")}</button>
                <button type="button" onClick={onDone} className="min-h-10 px-3 rounded-control border border-line text-sm text-ink-muted">{tx("ביטול")}</button>
            </div>
        </div>
    );
}

function ShiftsOf({ week, title, onAsked }: { week: Week | null; title: string; onAsked: () => void }) {
    const [swapping, setSwapping] = useState<string | null>(null);
    const [now] = useState(() => Date.now());
    const done = useCallback(() => { setSwapping(null); onAsked(); }, [onAsked]);
    if (!week) return <div className="h-24 bg-white/60 animate-pulse rounded-card" />;
    return (
        <section className={card}>
            <h2 className="px-4 py-3 border-b border-line font-bold text-ink">{title} <span className="font-normal text-ink-muted">{ddmm(week.week_start)}–{ddmm(addDays(week.week_start, 6))}</span></h2>
            {!week.published_at ? <p className="px-4 py-3 text-sm text-ink-muted">{tx("הסידור לשבוע הזה עוד לא פורסם.")}</p>
                : week.shifts.length === 0 ? <p className="px-4 py-3 text-sm text-ink-muted">{tx("אין לך משמרות בשבוע הזה.")}</p> : (
                <ul className="divide-y divide-line">
                    {week.shifts.map(s => (
                        <li key={s.id}>
                            <div className="flex items-center gap-3 px-4 py-2.5">
                                <span className="flex-1 font-semibold text-ink">{tx("יום ")}{DAYS[new Date(`${s.date}T12:00:00`).getDay()]} <span className="font-normal text-ink-muted">{ddmm(s.date)}</span>
                                    {s.note && <span className="block text-xs font-normal text-ink-muted">{s.note}</span>}</span>
                                <span className="tabular-nums font-bold text-brand-text">{s.start}–{s.end}</span>
                                {new Date(`${s.date}T${s.start}:00`).getTime() > now && swapping !== s.id && (
                                    <button type="button" onClick={() => setSwapping(s.id)} aria-label={tx("בקשת החלפה")}
                                        className="inline-flex items-center gap-1 min-h-9 px-2 rounded-control text-xs font-semibold text-ink-muted border border-line hover:bg-surface-muted">
                                        <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden /> {tx("החלפה")}
                                    </button>
                                )}
                            </div>
                            {swapping === s.id && <SwapForm shift={s} onDone={done} />}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

function TimeOffForm({ onDone }: { onDone: () => void }) {
    const today = ymd(new Date());
    const [kind, setKind] = useState<"vacation" | "sick" | "other">("vacation");
    const [from, setFrom] = useState(today);
    const [to, setTo] = useState(today);
    const [note, setNote] = useState("");
    const send = async () => {
        try {
            await apiFetch("/api/requests/time-off", { method: "POST", body: JSON.stringify({ kind, date_from: from, date_to: to < from ? from : to, note }) });
            toast.success(tx("הבקשה נשלחה לבעל העסק"));
            onDone();
        } catch (e) { toast.error(errText(e)); }
    };
    return (
        <div className="p-4 space-y-2">
            <div className="flex gap-1.5" role="radiogroup" aria-label={tx("סוג")}>
                {([["vacation", tx("חופשה")], ["sick", tx("מחלה")], ["other", tx("אחר")]] as const).map(([k, l]) => (
                    <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                        className={`min-h-9 px-3 rounded-control border text-sm font-semibold ${kind === k ? "border-brand-text bg-brand-soft text-brand-text" : "border-line text-ink-muted"}`}>{l}</button>
                ))}
            </div>
            {/* one under the other on a phone — the iPhone's date field is wider than half the screen */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block min-w-0 text-xs text-ink-muted">{tx("מתאריך")}<PickerBox type="date" label={tx("מתאריך")} value={from} onChange={v => setFrom(v)} className="mt-0.5 block w-full min-w-0 appearance-none rounded-control border border-line bg-white px-3 py-2 text-sm text-ink" /></label>
                <label className="block min-w-0 text-xs text-ink-muted">{tx("עד תאריך")}<PickerBox type="date" label={tx("עד תאריך")} value={to} onChange={v => setTo(v)} className="mt-0.5 block w-full min-w-0 appearance-none rounded-control border border-line bg-white px-3 py-2 text-sm text-ink" min={from} /></label>
            </div>
            <input value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder={tx("הערה (לא חובה)")} className="w-full rounded-control border border-line px-2 py-1.5 text-sm" />
            <button type="button" onClick={send} className="w-full min-h-10 rounded-control bg-brand hover:bg-brand-hover text-on-brand text-sm font-bold">{tx("שליחה לבעל העסק")}</button>
        </div>
    );
}

function Requests({ lists, reload }: { lists: Lists | null; reload: () => void }) {
    const [asking, setAsking] = useState(false);
    const act = async (path: string, body?: object) => {
        try { await apiFetch(path, { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) }); reload(); }
        catch (e) { toast.error(errText(e)); }
    };
    if (!lists) return null;
    return (
        <>
            {lists.to_me.length > 0 && (
                <section className={card}>
                    <h2 className="px-4 py-3 border-b border-line font-bold text-ink">{tx("מבקשים ממך להחליף")}</h2>
                    <ul className="divide-y divide-line">
                        {lists.to_me.map(r => (
                            <li key={r.id} className="px-4 py-3 space-y-2">
                                <div className="text-sm text-ink"><b>{r.name}</b>: {r.summary}{r.note && <span className="text-ink-muted"> — &quot;{r.note}&quot;</span>}</div>
                                <div className="flex gap-2">
                                    <button type="button" onClick={() => act(`/api/requests/${r.id}/answer`, { accept: true })} className="inline-flex items-center gap-1 min-h-10 px-3 rounded-control bg-success text-white text-sm font-bold"><Check className="w-4 h-4" aria-hidden />{tx(" מסכים/ה")}</button>
                                    <button type="button" onClick={() => act(`/api/requests/${r.id}/answer`, { accept: false })} className="inline-flex items-center gap-1 min-h-10 px-3 rounded-control border border-line text-sm font-semibold text-ink"><X className="w-4 h-4" aria-hidden />{tx(" לא יכול/ה")}</button>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            <section className={card}>
                <div className="px-4 py-3 border-b border-line flex items-center gap-2">
                    <h2 className="flex-1 font-bold text-ink">{tx("הבקשות שלי")}</h2>
                    {!asking && <button type="button" onClick={() => setAsking(true)} className="inline-flex items-center gap-1 min-h-9 px-3 rounded-control text-sm font-semibold text-brand-text hover:bg-brand-soft"><Plane className="w-4 h-4" aria-hidden />{tx(" חופשה / מחלה")}</button>}
                </div>
                {asking && <TimeOffForm onDone={() => { setAsking(false); reload(); }} />}
                {lists.mine.length === 0 ? <p className="px-4 py-3 text-sm text-ink-muted">{tx("אין בקשות.")}</p> : (
                    <ul className="divide-y divide-line">
                        {lists.mine.map(r => (
                            <li key={r.id} className="px-4 py-2.5 flex flex-wrap items-center gap-2 text-sm">
                                <span className="flex-1 min-w-0 text-ink">{r.summary}{r.kind === "swap" && r.target_name && <> · {r.target_name}</>}
                                    {r.decision_note && <span className="block text-xs text-ink-muted">{r.decision_note}</span>}</span>
                                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.label}</span>
                                {(r.status === "waiting_colleague" || r.status === "waiting_owner") && (
                                    <button type="button" onClick={() => act(`/api/requests/${r.id}/cancel`)} className="text-xs font-semibold text-ink-muted underline">{tx("ביטול")}</button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </>
    );
}

function MyShifts() {
    const [now, setNow] = useState<Week | null>(null);
    const [next, setNext] = useState<Week | null>(null);
    const [lists, setLists] = useState<Lists | null>(null);
    const nextStart = addDays(thisSunday(), 7);

    const load = useCallback(() => {
        apiFetch<Week>(`/api/schedule/week?start=${thisSunday()}`).then(setNow).catch(() => {});
        apiFetch<Week>(`/api/schedule/week?start=${nextStart}`).then(setNext).catch(() => {});
        apiFetch<Lists>("/api/requests").then(setLists).catch(() => {});
    }, [nextStart]);
    useEffect(() => { load(); }, [load]);

    const setConstraint = async (date: string, kind: string, note = "") => {
        try {
            await apiFetch("/api/schedule/constraints", { method: "PUT", body: JSON.stringify({ date, kind, note }) });
            load();
        } catch (e) { toast.error(errText(e)); }
    };
    const due = next ? new Date(next.deadline) : null;

    return (
        <div className="p-4 md:p-8 max-w-2xl mx-auto space-y-4">
            <h1 className="flex items-center gap-2 text-2xl font-black text-ink"><CalendarClock className="w-6 h-6 text-brand-text" aria-hidden />{tx(" המשמרות שלי")}</h1>
            <ShiftsOf week={now} title={tx("השבוע")} onAsked={load} />
            <ShiftsOf week={next} title={tx("השבוע הבא")} onAsked={load} />
            <Requests lists={lists} reload={load} />

            {next && (
                <section className={card}>
                    <div className="px-4 py-3 border-b border-line">
                        <h2 className="font-bold text-ink">{tx("אילוצים לשבוע הבא")}</h2>
                        <p className="text-sm text-ink-muted mt-0.5 flex items-center gap-1">
                            {!next.can_send && <Lock className="w-3.5 h-3.5" aria-hidden />}
                            {next.can_send && due ? tx("אפשר להגיש עד יום {0} {1}", { 0: DAYS[due.getDay()], 1: due.toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" }) })
                                : tx("המועד להגשת אילוצים עבר — לשינוי מדברים עם בעל העסק")}
                        </p>
                    </div>
                    <ul className="divide-y divide-line">
                        {DAYS.map((d, i) => {
                            const date = addDays(next.week_start, i);
                            const c = next.constraints.find(x => x.date === date);
                            return (
                                <li key={date} className="px-4 py-2.5 space-y-1.5">
                                    <div className="font-semibold text-ink">{tx("יום ")}{d} <span className="font-normal text-ink-muted">{ddmm(date)}</span></div>
                                    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={tx("יום {0}", { 0: d })}>
                                        {CHOICES.map(ch => {
                                            const on = (c?.kind ?? "") === ch.kind;
                                            return (
                                                <button key={ch.kind || "ok"} type="button" role="radio" aria-checked={on} disabled={!next.can_send}
                                                    onClick={() => setConstraint(date, ch.kind, ch.kind ? c?.note ?? "" : "")}
                                                    className={`min-h-9 px-3 rounded-control border text-sm font-semibold disabled:opacity-60 ${on ? "border-brand-text bg-brand-soft text-brand-text" : "border-line text-ink-muted"}`}>
                                                    {ch.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {c && next.can_send && (
                                        <input defaultValue={c.note} maxLength={200} placeholder={tx("הערה (לא חובה) — למשל: עד 12:00")}
                                            onBlur={e => e.target.value !== c.note && setConstraint(date, c.kind, e.target.value)}
                                            className="w-full rounded-control border border-line px-2 py-1.5 text-sm" />
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}
        </div>
    );
}

export default function MyShiftsPage() {
    return <RequireAuth><AppShell title={tx("המשמרות שלי")}><MyShifts /></AppShell></RequireAuth>;
}
