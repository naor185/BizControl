"use client";

import { useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
    Check, ChevronDown, ClipboardCheck, Dumbbell, Ear, Eye, Flower2, Gem, Hand, HandHeart, Heart, Layers, LayoutGrid,
    MessagesSquare, PenTool, Scissors, Search, Smile, Sparkles, X, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ICON_STROKE } from "@/lib/design";
import { intl, tx } from "@/lib/i18n";
import { durationText } from "@/lib/format";
import { FIELD, FieldLabel } from "@/components/calendar/booking-ui";

// The services of a new appointment (the owner's mockup, 2026-12-18): the business's own categories as cards, the
// services of the open one under them, and every service picked — from one category or several — in one list. A
// business without categories (all of them, the day this was written) sees its services straight away. Nothing here
// is made up: the categories, lengths and prices are the ones set in the services page, in its order.

export type PickService = {
    id: string;
    name: string;
    duration_minutes: number;
    duration_varies?: boolean;
    price_cents: number;
    category?: string | null;
};

/** Services shown at once without categories — the rest under "כל השירותים" (a business with 50 services) */
const QUICK = 8;

/** A category's icon, from the words in its name — a business names its own, so anything else gets the plain one */
const ICONS: [RegExp, LucideIcon][] = [
    [/קעקוע|טאטו|tattoo/i, PenTool],
    [/פירסינג|piercing|עגיל|נזם/i, Ear],
    [/ייעוץ|יעוץ|התייעצות|consult/i, MessagesSquare],
    [/ביקור|בדיק|מעקב|check|follow/i, ClipboardCheck],
    [/לייזר|הסרה|laser|removal/i, Zap],
    [/ציפורנ|מניקור|פדיקור|nail|manicure|pedicure/i, Hand],
    [/שיער|תספורת|פן|hair|barber/i, Scissors],
    [/גבות|ריסים|brow|lash/i, Eye],
    [/עיסוי|ספא|massage|spa/i, HandHeart],
    [/שיניים|הלבנה|dental|teeth|whiten/i, Smile],
    [/כושר|אימון|יוגה|פילאטיס|fitness|training|yoga|pilates/i, Dumbbell],
    [/תכשיט|יהלום|jewel|diamond/i, Gem],
    [/זוג|couple/i, Heart],
    [/פנים|טיפול|קוסמטיק|facial|treatment|beauty|cosmetic/i, Flower2],
];
export function categoryIcon(name: string): LucideIcon {
    return ICONS.find(([re]) => re.test(name))?.[1] ?? Sparkles;
}

function money(cents: number): string {
    return new Intl.NumberFormat(intl(), { style: "currency", currency: "ILS", maximumFractionDigits: 0 }).format(cents / 100);
}

function lengthText(s: PickService): string {
    return s.duration_varies ? tx("משך משתנה") : durationText(s.duration_minutes);
}

/** "2026-12-15T10:00" + minutes → the same day's "2026-12-15T13:00"; null past midnight (an end is that day's hour) */
function endAfter(start: string, minutes: number): string | null {
    const d = new Date(start);
    if (Number.isNaN(d.getTime())) return null;
    const e = new Date(d.getTime() + minutes * 60_000);
    if (e.getDate() !== d.getDate()) return null;
    const two = (n: number) => String(n).padStart(2, "0");
    return `${start.slice(0, 10)}T${two(e.getHours())}:${two(e.getMinutes())}`;
}

function minutesBetween(start: string, end: string): number | null {
    const a = new Date(start).getTime(), b = new Date(end).getTime();
    return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / 60_000);
}

type Group = { key: string; name: string; list: PickService[] };

export default function ServicePicker({ services, picked, onToggle, startAt, endAt, onFitEnd }: {
    services: PickService[];
    /** the services picked, in the order picked (the first is the appointment's own) */
    picked: string[];
    onToggle: (id: string) => void;
    /** the appointment's start and end ("2026-12-15T10:00") — to offer the end the services add up to */
    startAt: string;
    endAt: string;
    onFitEnd: (end: string) => void;
}) {
    // the categories in the services page's order; services without one under "כללי" (as there), last
    const groups = useMemo<Group[]>(() => {
        const byKey = new Map<string, PickService[]>();
        for (const s of services) {
            const key = s.category?.trim() || "";
            if (!byKey.has(key)) byKey.set(key, []);
            byKey.get(key)!.push(s);
        }
        const out = [...byKey.entries()].map(([key, list]) => ({ key, name: key || tx("כללי"), list }));
        return [...out.filter(g => g.key), ...out.filter(g => !g.key)];
    }, [services]);
    const chosen = useMemo(() => {
        const byId = new Map(services.map(s => [s.id, s]));
        return picked.map(id => byId.get(id)).filter((s): s is PickService => !!s);
    }, [services, picked]);

    const hasCats = groups.length > 1;
    const [view, setView] = useState<"quick" | "all">("quick");
    const [openKey, setOpenKey] = useState<string | null>(null);
    const [expanded, setExpanded] = useState(true);
    const [query, setQuery] = useState("");
    // the open category: the one tapped, else the first picked service's, else the first
    const activeKey = openKey ?? (chosen[0] ? chosen[0].category?.trim() || "" : groups[0]?.key ?? "");
    const active = groups.find(g => g.key === activeKey) ?? groups[0];
    const tabs = hasCats || services.length > QUICK;

    return (
        <div className="@container/svc">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <FieldLabel icon={Layers} required className="mb-0">{tx("שירות / טיפול")}</FieldLabel>
                {tabs && (
                    <div className="flex gap-1.5">
                        <Tab on={view === "quick"} icon={Zap} onClick={() => setView("quick")}>{tx("בחירה מהירה")}</Tab>
                        <Tab on={view === "all"} icon={LayoutGrid} onClick={() => setView("all")}>{tx("כל השירותים")}</Tab>
                    </div>
                )}
            </div>

            {services.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-500">
                    {tx("עוד לא הוגדרו שירותים — כתבו את הטיפול בכותרת למטה. שירותים מוסיפים בדף השירותים.")}
                </p>
            ) : view === "all" ? (
                <AllServices groups={groups} withHeadings={hasCats} query={query} onQuery={setQuery} picked={picked} onToggle={onToggle} />
            ) : hasCats ? (
                <>
                    {/* a strip that scrolls sideways on a phone; on a wide screen the cards share the row (and wrap past
                        it); the badge counts what's picked in each */}
                    <div className="-mx-2 flex snap-x gap-2 overflow-x-auto px-2 pb-1 pt-2 [scrollbar-width:none] @xl/svc:mx-0 @xl/svc:flex-wrap @xl/svc:gap-2.5 @xl/svc:overflow-visible @xl/svc:px-0">
                        {groups.map(g => {
                            const Icon = categoryIcon(g.name);
                            const n = g.list.filter(s => picked.includes(s.id)).length;
                            const on = g.key === active?.key;
                            return (
                                <button key={g.key || "-"} type="button" aria-pressed={on}
                                    onClick={() => { setOpenKey(g.key); setExpanded(true); }}
                                    className={cn("relative flex min-h-[5.25rem] w-[5.75rem] shrink-0 snap-start flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2.5 text-center transition @xl/svc:w-auto @xl/svc:max-w-[11rem] @xl/svc:flex-[1_1_7.5rem]",
                                        on ? "border-blue-500 bg-blue-50/80 text-blue-700 ring-1 ring-blue-500/40"
                                            : "border-slate-200 bg-white text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-blue-300 hover:bg-slate-50")}>
                                    <Icon className={cn("size-6", on ? "text-blue-600" : "text-slate-500")} strokeWidth={ICON_STROKE} aria-hidden />
                                    <span className="line-clamp-2 text-[13px] font-bold leading-tight">{g.name}</span>
                                    {n > 0 && (
                                        <span className="absolute -top-1.5 -start-1.5 grid size-6 place-items-center rounded-full bg-blue-600 text-[11px] font-bold text-white ring-2 ring-white"
                                            aria-label={tx("נבחרו {0}", { 0: n })}>
                                            {n > 1 ? n : <Check className="size-3.5" strokeWidth={3} aria-hidden />}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    {active && (
                        <div className="mt-3 rounded-2xl border border-slate-200/80 bg-slate-50/70">
                            <button type="button" onClick={() => setExpanded(v => !v)} aria-expanded={expanded}
                                className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500">
                                {(() => { const Icon = categoryIcon(active.name); return (
                                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-blue-600 shadow-[0_1px_2px_rgba(15,23,42,0.06)] @xl/svc:hidden">
                                        <Icon className="size-5" strokeWidth={ICON_STROKE} aria-hidden />
                                    </span>
                                ); })()}
                                <span className="min-w-0 flex-1">
                                    <span className="block font-bold text-slate-900">{active.name}</span>
                                    <span className="block text-xs text-slate-500">{tx("אפשר לבחור כמה — גם מקטגוריות שונות")}</span>
                                </span>
                                <ChevronDown className={cn("size-5 shrink-0 text-slate-500 transition-transform", expanded && "rotate-180")} strokeWidth={ICON_STROKE} aria-hidden />
                            </button>
                            {expanded && <div className="px-3 pb-3"><Options list={active.list} picked={picked} onToggle={onToggle} /></div>}
                        </div>
                    )}
                </>
            ) : (
                (() => {
                    // no categories: the first ones, and any picked further down — the rest one tap away
                    const first = services.slice(0, QUICK);
                    const shown = [...first, ...services.slice(QUICK).filter(s => picked.includes(s.id))];
                    const more = services.length - shown.length;
                    return (
                        <>
                            <Options list={shown} picked={picked} onToggle={onToggle} />
                            {more > 0 && (
                                <button type="button" onClick={() => setView("all")}
                                    className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-bold text-blue-700 hover:bg-blue-50">
                                    <LayoutGrid className="size-4" strokeWidth={ICON_STROKE} aria-hidden />
                                    {tx("עוד {0} שירותים", { 0: more })}
                                </button>
                            )}
                        </>
                    );
                })()
            )}

            {chosen.length > 0 && (
                <Summary chosen={chosen} onToggle={onToggle} startAt={startAt} endAt={endAt} onFitEnd={onFitEnd} />
            )}
        </div>
    );
}

function Tab({ on, icon: Icon, onClick, children }: { on: boolean; icon: LucideIcon; onClick: () => void; children: React.ReactNode }) {
    return (
        <button type="button" onClick={onClick} aria-pressed={on}
            className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-bold transition",
                on ? "border-blue-600 bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50")}>
            <Icon className="size-4" strokeWidth={ICON_STROKE} aria-hidden />
            {children}
        </button>
    );
}

function Options({ list, picked, onToggle }: { list: PickService[]; picked: string[]; onToggle: (id: string) => void }) {
    return (
        <div className="grid gap-2 @xl/svc:grid-cols-2 @4xl/svc:grid-cols-3">
            {list.map(s => <Option key={s.id} service={s} on={picked.includes(s.id)} onToggle={onToggle} />)}
        </div>
    );
}

/** One service — a tap anywhere on the row picks it, another takes it off */
function Option({ service: s, on, onToggle }: { service: PickService; on: boolean; onToggle: (id: string) => void }) {
    return (
        <label className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-500",
            on ? "border-blue-500 bg-blue-50/70" : "border-slate-200 bg-white hover:border-blue-300")}>
            <input type="checkbox" className="sr-only" checked={on} onChange={() => onToggle(s.id)} />
            <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-md border-2 transition",
                on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white")}>
                {on && <Check className="size-3.5" strokeWidth={3} />}
            </span>
            <span className={cn("min-w-0 flex-1 text-[15px] font-semibold leading-snug", on ? "text-blue-900" : "text-slate-800")}>{s.name}</span>
            <span className="flex shrink-0 items-center gap-2 text-xs font-semibold tabular-nums text-slate-500">
                <span>{lengthText(s)}</span>
                {s.price_cents > 0 && <>
                    <span aria-hidden className="h-3 w-px bg-slate-300" />
                    <span className="text-slate-700">{money(s.price_cents)}</span>
                </>}
            </span>
        </label>
    );
}

/** Every service, a search by name, under their categories */
function AllServices({ groups, withHeadings, query, onQuery, picked, onToggle }: {
    groups: Group[]; withHeadings: boolean; query: string; onQuery: (q: string) => void; picked: string[]; onToggle: (id: string) => void;
}) {
    const q = query.trim().toLowerCase();
    const found = groups
        .map(g => ({ ...g, list: q ? g.list.filter(s => s.name.toLowerCase().includes(q) || g.name.toLowerCase().includes(q)) : g.list }))
        .filter(g => g.list.length > 0);
    return (
        <div>
            <div className="relative mb-3">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" strokeWidth={ICON_STROKE} aria-hidden />
                <input type="search" value={query} onChange={e => onQuery(e.target.value)} placeholder={tx("חיפוש שירות לפי שם...")}
                    aria-label={tx("חיפוש שירות")} className={cn(FIELD, "ps-9 font-medium")} />
            </div>
            {found.length === 0 ? (
                <p className="py-3 text-center text-sm text-slate-500">{tx("לא נמצא שירות בשם \"{0}\"", { 0: query.trim() })}</p>
            ) : (
                <div className="space-y-3">
                    {found.map(g => {
                        const Icon = categoryIcon(g.name);
                        return (
                            <section key={g.key || "-"}>
                                {withHeadings && (
                                    <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500">
                                        <Icon className="size-4 text-slate-400" strokeWidth={ICON_STROKE} aria-hidden />
                                        {g.name}
                                        <span className="font-medium text-slate-400 tabular-nums">({g.list.length})</span>
                                    </h4>
                                )}
                                <Options list={g.list} picked={picked} onToggle={onToggle} />
                            </section>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/** What's picked, its length and price-list total — and the end those lengths come to, offered, never set by itself */
function Summary({ chosen, onToggle, startAt, endAt, onFitEnd }: {
    chosen: PickService[]; onToggle: (id: string) => void; startAt: string; endAt: string; onFitEnd: (end: string) => void;
}) {
    const varies = chosen.some(s => s.duration_varies);
    const total = chosen.reduce((m, s) => m + (s.duration_varies ? 0 : s.duration_minutes), 0);
    const priced = chosen.filter(s => s.price_cents > 0);
    const sum = priced.reduce((c, s) => c + s.price_cents, 0);
    const now = minutesBetween(startAt, endAt);
    const fit = !varies && total > 0 && now !== total ? endAfter(startAt, total) : null;
    return (
        <div className="mt-3 rounded-2xl border border-blue-100 bg-blue-50/50 px-3.5 py-3">
            <div className="mb-2 text-xs font-bold text-slate-500">{tx("השירותים שנבחרו")} <span className="tabular-nums">({chosen.length})</span></div>
            <ul className="flex flex-wrap gap-1.5">
                {chosen.map(s => (
                    <li key={s.id} className="flex items-center gap-1.5 rounded-full border border-blue-200 bg-white py-0.5 pe-0.5 ps-3 text-sm font-semibold text-slate-800">
                        <span>{s.name}</span>
                        <span className="text-xs font-medium tabular-nums text-slate-500">· {lengthText(s)}</span>
                        <button type="button" onClick={() => onToggle(s.id)} aria-label={tx("הסרת {0}", { 0: s.name })}
                            className="grid size-7 place-items-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600">
                            <X className="size-3.5" strokeWidth={2.5} aria-hidden />
                        </button>
                    </li>
                ))}
            </ul>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-slate-600">
                <span>
                    {tx("משך כולל:")} <b className="tabular-nums text-slate-900">{total > 0 ? durationText(total) : tx("משך משתנה")}</b>
                    {varies && total > 0 && <span className="text-slate-500"> {tx("+ משך משתנה")}</span>}
                </span>
                {priced.length > 0 && (
                    <span>
                        {tx("מחיר לפי המחירון:")} <b className="tabular-nums text-slate-900">{money(sum)}</b>
                        {priced.length < chosen.length && <span className="text-slate-500"> {tx("(בלי השירותים שאין להם מחיר)")}</span>}
                    </span>
                )}
                {fit && (
                    <button type="button" onClick={() => onFitEnd(fit)}
                        className="inline-flex min-h-8 items-center rounded-lg px-1.5 font-bold text-blue-700 underline-offset-2 hover:bg-blue-100/60 hover:underline">
                        {tx("קביעת שעת הסיום ל-{0}", { 0: fit.slice(11, 16) })}
                    </button>
                )}
            </div>
        </div>
    );
}
