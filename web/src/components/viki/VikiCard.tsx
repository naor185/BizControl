"use client";

// ויקי on לוח בקרה (the owner, 2026-10-16): her summary of the week / the month, her suggestions for now, worked out from the business's own numbers
// (api/viki_routes, services/viki) — each with its button, and "עשיתי" / "לא רלוונטי" to put it away. Here too the
// switch that lets her pop in when something happens (components/viki/VikiPopper). Not shown to someone who may not
// see the money.
// Since 2026-12-18 (the owner's mockup) לוח בקרה shows her as a compact blue card — "ויקי | תובנות והמלצות", up to
// three insights (VikiInsights) — and this full analysis behind "הצג ניתוח מלא"; both from one load (useViki).
// A suggestion (her engine, with its button) gets "עשיתי" / "לא רלוונטי"; a line of information (the week, the summary,
// what's ahead, BizFind) only "הסתר" — there's nothing in it to do (the owner, 2026-12-18).
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { followSection } from "@/lib/sectionLinks";
import { CalendarDays, ChevronLeft, CircleCheck, Lightbulb, ScanSearch, Sparkles, Target, TriangleAlert, X } from "lucide-react";
import { ICON_STROKE } from "@/lib/design";
import { apiFetch } from "@/lib/api";
import { Switch } from "@/components/ui/switch";
import Viki from "./Viki";
import { popupsOn, setPopupsOn } from "./vikiPrefs";

import { tx } from "@/lib/i18n";
type Suggestion = { key: string; tone: "warn" | "tip" | "good"; text: string; action: { label: string; href: string } | null };
// the week's (Sunday) or the month's (the 1st) — services/viki_summary
// each line with its key beside it (api/viki_routes._line_key) — "עשיתי" / "לא רלוונטי" puts it away until the next
// period; the ones put away don't come (focus null when it was)
type Summary = { kind: "weekly" | "monthly"; title: string; good: string[]; improve: string[]; focus: string | null;
                 good_keys?: string[]; improve_keys?: string[]; focus_key?: string | null };
// from Thursday: next week and the one after, as the calendar stands now — services/viki_summary.ahead
type Ahead = { title: string; lines: string[]; keys?: string[] };
// the week we're in: what was done, what's still ahead, this week's step towards the goal, a bit of next week —
// services/viki_summary.this_week (the owner, 2026-10-27)
type WeekLine = { kind: "done" | "ahead" | "goal" | "next"; text: string; key?: string };
type Week = { title: string; lines: WeekLine[] };
// one line about BizFind, only when the business is visible there and something stands out — services/viki_bizfind
type BizFindLine = { tone: "good" | "warn" | "info"; text: string; key?: string };
const WEEK_ICON = {
    done: { icon: CircleCheck, fg: "text-emerald-600" },
    ahead: { icon: CalendarDays, fg: "text-sky-600" },
    goal: { icon: Target, fg: "text-sky-800" },
    next: { icon: CalendarDays, fg: "text-slate-400" },
};

const TONE = {
    warn: { icon: TriangleAlert, ring: "border-orange-200 bg-orange-50/60", fg: "text-orange-600" },
    tip: { icon: Lightbulb, ring: "border-sky-200 bg-sky-50/60", fg: "text-sky-600" },
    good: { icon: CircleCheck, ring: "border-emerald-200 bg-emerald-50/60", fg: "text-emerald-600" },
};
// what kind of insight it is, at a glance — a warning, a tip, good news, or plain information
type Tone = "warn" | "tip" | "good" | "info";
const LOOK: Record<Tone, { circle: string; fg: string; label: string }> = {
    warn: { circle: "bg-orange-50", fg: "text-orange-600", label: "text-orange-700" },
    tip: { circle: "bg-sky-50", fg: "text-sky-600", label: "text-sky-700" },
    good: { circle: "bg-emerald-50", fg: "text-emerald-600", label: "text-emerald-700" },
    info: { circle: "bg-slate-100", fg: "text-slate-500", label: "text-slate-500" },
};

/** Her data, loaded once for the screen — the compact card and the full analysis share it. */
export function useViki() {
    const [items, setItems] = useState<Suggestion[] | null>(null);
    const [more, setMore] = useState(0);
    const [summary, setSummary] = useState<Summary | null>(null);
    const [ahead, setAhead] = useState<Ahead | null>(null);
    const [week, setWeek] = useState<Week | null>(null);
    const [bizfind, setBizfind] = useState<BizFindLine | null>(null);
    const [hidden, setHidden] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);

    const load = () => apiFetch<{ suggestions: Suggestion[]; more: number; summary: Summary | null; ahead?: Ahead | null; week?: Week | null;
                                  bizfind?: BizFindLine | null }>("/api/viki")
        .then(r => { setItems(r.suggestions); setMore(r.more); setSummary(r.summary); setAhead(r.ahead ?? null); setWeek(r.week ?? null);
                     setBizfind(r.bizfind ?? null); })
        .catch(() => setHidden(true));

    useEffect(() => { load(); }, []);
    // a lead answered, deleted or made a client in the leads list (it says "leads-changed") — her "a lead is waiting"
    // follows at once, not after a reload (the owner, 2026-10-27: deleted the lead, the alert stayed)
    useEffect(() => {
        const again = () => { load(); };
        window.addEventListener("leads-changed", again);
        return () => window.removeEventListener("leads-changed", again);
    }, []);

    // "עשיתי" / "לא רלוונטי" — a suggestion or any line of her analysis (the owner, 2026-12-18: "let me remove what
    // isn't relevant, from every place she is"); the card and the full analysis read the same answer, so it goes
    // from both at once
    const dismiss = async (key: string, kind: "done" | "not_relevant") => {
        setBusy(key);
        try {
            await apiFetch("/api/viki/answer", { method: "POST", body: JSON.stringify({ key, kind }) });
            await load();
        } catch { /* stays */ } finally { setBusy(null); }
    };
    const answer = (s: Suggestion, kind: "done" | "not_relevant") => dismiss(s.key, kind);
    return { items, more, summary, ahead, week, bizfind, hidden, busy, answer, dismiss };
}
export type VikiState = ReturnType<typeof useViki>;

/** Behind a small ✕, so the line itself stays quiet and readable: "עשיתי" / "לא רלוונטי" for a suggestion, "הסתר"
 *  for a line of information (`info`) — gone until its next period either way. */
function PutAway({ id, viki, info = false }: { id?: string | null; viki: VikiState; info?: boolean }) {
    const [open, setOpen] = useState(false);
    if (!id) return null;
    const busy = viki.busy === id;
    if (!open) {
        return (
            <button type="button" onClick={() => setOpen(true)}
                aria-label={info ? tx("להסתיר את השורה עד התקופה הבאה") : tx("להסתיר — עשיתי או לא רלוונטי")} title={info ? tx("הסתר") : tx("עשיתי / לא רלוונטי")}
                className="shrink-0 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40">
                <X className="h-4 w-4" strokeWidth={ICON_STROKE} aria-hidden />
            </button>
        );
    }
    if (info) {
        return (
            <button type="button" disabled={busy} onClick={() => viki.dismiss(id, "not_relevant")}
                className="min-h-7 shrink-0 rounded-lg bg-slate-100 px-2 text-[11px] font-bold text-slate-600 transition hover:bg-slate-200 disabled:opacity-50">{tx("הסתר")}</button>
        );
    }
    return (
        <span className="flex shrink-0 flex-wrap items-center gap-1">
            <button type="button" disabled={busy} onClick={() => viki.dismiss(id, "done")}
                className="min-h-7 rounded-lg bg-emerald-50 px-2 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50">{tx("עשיתי")}</button>
            <button type="button" disabled={busy} onClick={() => viki.dismiss(id, "not_relevant")}
                className="min-h-7 rounded-lg bg-slate-100 px-2 text-[11px] font-bold text-slate-600 transition hover:bg-slate-200 disabled:opacity-50">{tx("לא רלוונטי")}</button>
        </span>
    );
}

/** Her insights, most important first, taken from the full analysis as it is — her suggestions (in her own order),
 *  BizFind's line, then the summary's focus and what to improve, the week's goal and lines, what's ahead, what went
 *  well. Nothing added: each one is a line she wrote; the label says which part it comes from, the tone what kind it is.
 *  Each one once (the same words twice count once). The owner, 2026-12-18: the card said "no suggestions" while the
 *  full analysis had a week and a summary in it. */
type Insight = { key: string; id: string | null; label: string; text: string; icon: typeof Lightbulb; tone: Tone;
                 suggestion: boolean; action: Suggestion["action"] };
export function vikiInsights(v: VikiState): Insight[] {
    const out: Insight[] = [];
    const add = (key: string, id: string | null | undefined, label: string, text: string | null, icon: typeof Lightbulb, tone: Tone,
                 suggestion = false, action: Suggestion["action"] = null) => {
        if (text && !out.some(i => i.text === text)) out.push({ key, id: id ?? null, label, text, icon, tone, suggestion, action });
    };
    const SUGGESTION_LABEL = { warn: tx("שימו לב"), tip: tx("המלצה"), good: tx("מצוין") };
    for (const s of v.items ?? []) add(`s-${s.key}`, s.key, SUGGESTION_LABEL[s.tone], s.text, TONE[s.tone].icon, s.tone, true, s.action);
    if (v.bizfind) add("bizfind", v.bizfind.key, "BizFind", v.bizfind.text, ScanSearch, v.bizfind.tone);
    if (v.summary?.focus) add("focus", v.summary.focus_key, tx("במה להתמקד"), v.summary.focus, Target, "tip");
    (v.summary?.improve ?? []).forEach((line, i) => add(`improve-${line}`, v.summary?.improve_keys?.[i], tx("מה לשפר"), line, TriangleAlert, "warn"));
    for (const line of (v.week?.lines ?? []).filter(l => l.kind === "goal")) add(`goal-${line.text}`, line.key, tx("המטרה השבוע"), line.text, Target, "tip");
    const WEEK_LABEL = { done: tx("השבוע עד עכשיו"), ahead: tx("מה עוד השבוע"), next: tx("בשבוע הבא") };
    for (const line of (v.week?.lines ?? []).filter(l => l.kind !== "goal" && l.kind !== "next")) {
        const done = line.kind === "done";
        add(`week-${line.text}`, line.key, WEEK_LABEL[line.kind as "done" | "ahead"], line.text, done ? CircleCheck : CalendarDays, done ? "good" : "info");
    }
    (v.ahead?.lines ?? []).forEach((line, i) => add(`ahead-${line}`, v.ahead?.keys?.[i], v.ahead!.title, line, CalendarDays, "info"));
    (v.summary?.good ?? []).forEach((line, i) => add(`good-${line}`, v.summary?.good_keys?.[i], tx("מה עבד טוב"), line, CircleCheck, "good"));
    for (const line of (v.week?.lines ?? []).filter(l => l.kind === "next")) add(`next-${line.text}`, line.key, WEEK_LABEL.next, line.text, CalendarDays, "info");
    return out;
}

/** Nothing to show at all: "no new suggestions" when she has the business's numbers but nothing new in them (or
 *  everything was put away), "no data" when there's nothing to read yet — never "all looks good". */
function emptyText(v: VikiState): string {
    return v.summary || v.week || v.ahead ? tx("אין המלצות חדשות לטיפול") : tx("אין נתונים להצגה כרגע");
}

/** The compact blue card on לוח בקרה — up to three of her insights, and the way to the full analysis. As tall as
 *  what she has to say. */
export function VikiInsights({ viki, onFull }: { viki: VikiState; onFull: () => void }) {
    const pathname = usePathname();
    if (viki.hidden) return null;
    const all = vikiInsights(viki);
    const shown = all.slice(0, 3);
    // the rest of the lines in the full analysis — the ones there, each once
    const rest = all.length - shown.length;
    return (
        <section className="flex min-w-0 flex-col rounded-2xl bg-gradient-to-br from-blue-600 to-blue-800 p-4 sm:p-5 text-white shadow-[0_12px_32px_-16px_rgba(29,78,216,0.65)]">
            <header className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                    <h2 className="flex items-center gap-2 text-lg font-bold">
                        <Sparkles className="h-5 w-5 shrink-0 text-sky-200" strokeWidth={ICON_STROKE} aria-hidden />{tx("ויקי | תובנות והמלצות")}
                    </h2>
                    <p className="mt-0.5 text-sm text-blue-100">{tx("העוזרת העסקית שלך")}</p>
                </div>
                <Viki size={shown.length ? 64 : 48} pose="wave" className="shrink-0 -my-2" />
            </header>
            <div className="mt-3 space-y-2">
                {viki.items === null ? (
                    [0, 1, 2].map(i => <div key={i} className="h-14 animate-pulse rounded-xl bg-white/15 motion-reduce:animate-none" />)
                ) : shown.length === 0 ? (
                    <p className="rounded-xl bg-white/10 px-3 py-2.5 text-sm text-blue-50">{emptyText(viki)}</p>
                ) : shown.map(i => {
                    const look = LOOK[i.tone];
                    const inner = (
                        <>
                            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${look.circle}`}>
                                <i.icon className={`h-[18px] w-[18px] ${look.fg}`} strokeWidth={ICON_STROKE} aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className={`block text-xs font-bold ${look.label}`}>{i.label}</span>
                                <span className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">{i.text}</span>
                            </span>
                            {i.action && <ChevronLeft className="h-4 w-4 shrink-0 text-slate-500 ltr:rotate-180" strokeWidth={ICON_STROKE} aria-hidden />}
                        </>
                    );
                    const cls = "flex min-w-0 flex-1 items-center gap-3 text-start";
                    return (
                        <div key={i.key} className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2.5">
                            {/* only her suggestions lead somewhere — a line of information has no button */}
                            {i.suggestion && i.action ? (
                                <Link href={i.action.href} onClick={e => followSection(e, i.action!.href, pathname)} title={i.action.label}
                                    className={`${cls} rounded-lg transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40`}>{inner}</Link>
                            ) : <div className={cls}>{inner}</div>}
                            <PutAway id={i.id} viki={viki} info={!i.suggestion} />
                        </div>
                    );
                })}
                {rest > 0 && <p className="text-center text-xs text-blue-100">{rest === 1 ? tx("ועוד תובנה אחת בניתוח המלא") : tx("ועוד {0} תובנות בניתוח המלא", { 0: rest })}</p>}
            </div>
            <button type="button" onClick={onFull}
                className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/60 text-sm font-bold text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <Sparkles className="h-4 w-4" strokeWidth={ICON_STROKE} aria-hidden />{tx("הצג ניתוח מלא")}
            </button>
        </section>
    );
}

/** Her full analysis — the week, the summary, what's ahead, every suggestion with "עשיתי" / "לא רלוונטי", the switch. */
export default function VikiCard({ viki }: { viki: VikiState }) {
    const { items, more, summary, ahead, week, bizfind, hidden, busy, answer } = viki;
    const [pops, setPops] = useState(popupsOn);
    const pathname = usePathname();

    if (hidden || items === null) return null;
    return (
        <div className="overflow-hidden">
            <div className="flex items-end gap-3 px-5 pt-4 bg-gradient-to-l from-sky-50 to-white border-b border-slate-100">
                <Viki size={84} pose="wave" className="shrink-0 -mb-1" />
                <div className="flex-1 min-w-0 pb-3">
                    <h3 className="font-bold text-slate-800">{tx("ויקי | תובנות והמלצות")}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{tx("מה כדאי לעשות עכשיו — מתוך המספרים של העסק שלך")}</p>
                </div>
                <label className="pb-3 flex items-center gap-2 text-xs text-slate-500 cursor-pointer select-none" title={tx("ויקי קופצת מהצד כשקורה משהו — ליד חדש, מקדמה ששולמה")}>
                    <span className="hidden sm:inline">{tx("ויקי קופצת כשקורה משהו")}</span>
                    <span className="sm:hidden">{tx("קופצת")}</span>
                    <Switch size="sm" checked={pops} onColor="bg-sky-500"
                        onChange={(v: boolean) => { setPops(v); setPopupsOn(v); }} />
                </label>
            </div>
            {/* the week we're in comes first — what was done and what will be done (the owner, 2026-10-27) */}
            {week && week.lines.length > 0 && (
                <div className="px-5 pt-4">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                        <div className="text-sm font-black text-slate-800">{week.title}</div>
                        <ul className="mt-2 space-y-1.5">
                            {week.lines.map(line => {
                                const k = WEEK_ICON[line.kind] ?? WEEK_ICON.ahead;
                                return (
                                    <li key={line.text} className={`flex items-start gap-2 text-sm ${line.kind === "goal" ? "font-bold text-sky-800" : "text-slate-700"}`}>
                                        <k.icon className={`w-4 h-4 shrink-0 mt-0.5 ${k.fg}`} aria-hidden /><span className="flex-1">{line.text}</span>
                                        <PutAway id={line.key} viki={viki} info />
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                </div>
            )}
            {summary && (summary.good.length > 0 || summary.improve.length > 0 || summary.focus) && (
                <div className="px-5 pt-4">
                    <div className="rounded-xl border border-slate-200 p-4">
                        <div className="text-sm font-black text-slate-800">{summary.title}</div>
                        {summary.good.length > 0 && (
                            <ul className="mt-2 space-y-1">
                                {summary.good.map((line, i) => (
                                    <li key={line} className="flex items-start gap-2 text-sm text-slate-700">
                                        <CircleCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" aria-hidden /><span className="flex-1">{line}</span>
                                        <PutAway id={summary.good_keys?.[i]} viki={viki} info />
                                    </li>
                                ))}
                            </ul>
                        )}
                        {summary.improve.length > 0 && (
                            <ul className="mt-2 space-y-1">
                                {summary.improve.map((line, i) => (
                                    <li key={line} className="flex items-start gap-2 text-sm text-slate-700">
                                        <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5 text-orange-600" aria-hidden /><span className="flex-1">{line}</span>
                                        <PutAway id={summary.improve_keys?.[i]} viki={viki} info />
                                    </li>
                                ))}
                            </ul>
                        )}
                        {summary.focus && (
                            <p className="mt-3 flex items-start gap-2 text-sm font-bold text-sky-800">
                                <Target className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /><span className="flex-1">{summary.focus}</span>
                                <PutAway id={summary.focus_key} viki={viki} info />
                            </p>
                        )}
                    </div>
                </div>
            )}
            {ahead && ahead.lines.length > 0 && (
                <div className="px-5 pt-4">
                    <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4">
                        <div className="text-sm font-black text-slate-800">{ahead.title}</div>
                        <ul className="mt-2 space-y-1">
                            {ahead.lines.map((line, i) => (
                                <li key={line} className="flex items-start gap-2 text-sm text-slate-700">
                                    <CalendarDays className="w-4 h-4 shrink-0 mt-0.5 text-sky-600" aria-hidden /><span className="flex-1">{line}</span>
                                    <PutAway id={ahead.keys?.[i]} viki={viki} info />
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            )}
            {/* BizFind — one line, only when the business is visible there and something stands out */}
            {bizfind && (
                <div className="px-5 pt-4">
                    <div className="rounded-xl border border-slate-200 p-4">
                        <div className="text-sm font-black text-slate-800">BizFind</div>
                        <p className="mt-2 flex items-start gap-2 text-sm text-slate-700">
                            <ScanSearch className={`w-4 h-4 shrink-0 mt-0.5 ${LOOK[bizfind.tone].fg}`} aria-hidden /><span className="flex-1">{bizfind.text}</span>
                            <PutAway id={bizfind.key} viki={viki} info />
                        </p>
                    </div>
                </div>
            )}
            {/* no suggestions: said as it is — "no new suggestions" when she has the numbers, "no data" when there's
                nothing yet; never "all looks good" under a summary full of things to improve (the owner, 2026-12-18) */}
            {items.length === 0 ? (
                <p className="px-5 py-4 text-sm text-slate-500">{vikiInsights(viki).length > 0 ? tx("אין המלצות חדשות לטיפול") : emptyText(viki)}</p>
            ) : (
                <ul className="p-4 space-y-3">
                    {items.map(s => {
                        const t = TONE[s.tone];
                        return (
                            <li key={s.key} className={`rounded-xl border p-3 ${t.ring}`}>
                                <div className="flex items-start gap-2.5">
                                    <t.icon className={`w-5 h-5 shrink-0 mt-0.5 ${t.fg}`} aria-hidden />
                                    <p className="flex-1 text-sm text-slate-700 leading-relaxed">{s.text}</p>
                                </div>
                                <div className="mt-2.5 flex flex-wrap items-center gap-2 ms-7">
                                    {s.action && (
                                        <Link href={s.action.href} onClick={e => followSection(e, s.action!.href, pathname)} className="min-h-9 inline-flex items-center px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition">
                                            {s.action.label}
                                        </Link>
                                    )}
                                    <button type="button" disabled={busy === s.key} onClick={() => answer(s, "done")}
                                        className="min-h-9 px-3 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white transition disabled:opacity-50">{tx("עשיתי")}</button>
                                    <button type="button" disabled={busy === s.key} onClick={() => answer(s, "not_relevant")}
                                        className="min-h-9 px-3 rounded-lg text-xs font-semibold text-slate-400 hover:bg-white transition disabled:opacity-50">{tx("לא רלוונטי")}</button>
                                </div>
                            </li>
                        );
                    })}
                    {more > 0 && <li className="text-xs text-slate-400 text-center">{tx("ועוד ")}{more === 1 ? tx("המלצה אחת") : tx("{0} המלצות", { 0: more })}{tx(" — יעלו כשתסיים עם אלה")}</li>}
                </ul>
            )}
        </div>
    );
}
