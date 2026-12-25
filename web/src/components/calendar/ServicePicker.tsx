"use client";

import { useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Check, ChevronDown, Layers, LayoutGrid, Search, X, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { ICON_STROKE } from "@/lib/design";
import { intl, tx } from "@/lib/i18n";
import { durationText } from "@/lib/format";
import { FIELD, FieldLabel } from "@/components/calendar/booking-ui";
import { IconGlyph, IconTile } from "@/components/serviceIcons/ServiceIcon";
import { normalize, resolveCategoryIcon, serviceIconKey, type IconKey, type IconMode } from "@/lib/serviceIcons/resolve";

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
    icon_mode?: IconMode;          // the service's icon (lib/serviceIcons) — auto / the owner's pick / none
    icon_key?: string | null;
};

/** Services shown at once without categories — the rest under "כל השירותים" (a business with 50 services) */
const QUICK = 8;

function money(cents: number): string {
    return new Intl.NumberFormat(intl(), { style: "currency", currency: "ILS", maximumFractionDigits: 0 }).format(cents / 100);
}

/** A service's length — nothing when it has none set (the owner, 2026-12-18: most services have no set length) */
function lengthText(s: PickService): string {
    return s.duration_varies ? "" : durationText(s.duration_minutes);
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

/** A category: its services, and its icon (lib/serviceIcons — from its name, else its services'; null when hidden) */
type Group = { key: string; name: string; list: PickService[]; icon: IconKey | null };

export default function ServicePicker({ services, picked, onChange, startAt, endAt, onFitEnd, businessType, showIcons = true }: {
    services: PickService[];
    /** the services picked, in the order picked (the first is the appointment's own) */
    picked: string[];
    onChange: (ids: string[]) => void;
    /** the appointment's start and end ("2026-12-15T10:00") — to offer the end the services add up to */
    startAt: string;
    endAt: string;
    onFitEnd: (end: string) => void;
    /** the business's field — helps pick the icons — and whether it shows them (settings) */
    businessType?: string | null;
    showIcons?: boolean;
}) {
    const iconOf = (s: PickService): IconKey | null => showIcons ? serviceIconKey(s, businessType) : null;
    // the categories in the services page's order; services without one under "כללי" (as there), last
    const groups = useMemo<Group[]>(() => {
        const byKey = new Map<string, PickService[]>();
        for (const s of services) {
            const key = s.category?.trim() || "";
            if (!byKey.has(key)) byKey.set(key, []);
            byKey.get(key)!.push(s);
        }
        const out = [...byKey.entries()].map(([key, list]) => ({
            key, name: key || tx("כללי"), list,
            icon: showIcons ? resolveCategoryIcon(key, businessType, list.map(x => serviceIconKey(x, businessType))) : null,
        }));
        return [...out.filter(g => g.key), ...out.filter(g => !g.key)];
    }, [services, businessType, showIcons]);
    const chosen = useMemo(() => {
        const byId = new Map(services.map(s => [s.id, s]));
        return picked.map(id => byId.get(id)).filter((s): s is PickService => !!s);
    }, [services, picked]);

    const hasCats = groups.length > 1;
    const [view, setView] = useState<"quick" | "all">("quick");
    const [openKey, setOpenKey] = useState<string | null>(null);
    const [query, setQuery] = useState("");
    const onToggle = (id: string) => onChange(picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id]);
    // The owner (2026-12-18): nothing looks pressed until tapped. A category of one service is that service — its
    // card picks it in one tap (קעקוע, ייעוץ, ביקורת). A category with a list opens it only when its card is tapped:
    // its general service ("פירסינג") is picked at once, and a kind picked instead replaces it ("הליקס") — or it stays
    // just "פירסינג". Another tap on the card closes the list; what was picked stays.
    const active = groups.find(g => g.key === openKey && g.list.length > 1) ?? null;
    /** the category's own general service — one named as the category ("פירסינג" in "פירסינג") */
    const generalOf = (g: Group) => g.list.find(s => normalize(s.name) === normalize(g.key));
    const tapList = (g: Group) => {
        if (openKey === g.key) { setOpenKey(null); return; }
        setOpenKey(g.key);
        const general = generalOf(g);
        if (general && !g.list.some(s => picked.includes(s.id))) onChange([...picked, general.id]);
    };
    /** in a list: kinds, or the general one — not both */
    const pickInList = (g: Group, id: string) => {
        if (picked.includes(id)) { onChange(picked.filter(x => x !== id)); return; }
        const general = generalOf(g);
        const rest = !general ? picked
            : id === general.id ? picked.filter(x => !g.list.some(s => s.id === x))      // just the general one
                : picked.filter(x => x !== general.id);                                   // a kind instead of it
        onChange([...rest, id]);
    };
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
                <p className="rounded-control border border-dashed border-line bg-surface-muted px-3.5 py-3 text-sm text-ink-muted">
                    {tx("עוד לא הוגדרו שירותים — כתבו את הטיפול בכותרת למטה. שירותים מוסיפים בדף השירותים.")}
                </p>
            ) : view === "all" ? (
                <AllServices groups={groups} withHeadings={hasCats} query={query} onQuery={setQuery} picked={picked} onToggle={onToggle}
                    iconOf={hasCats ? undefined : iconOf} />
            ) : hasCats ? (
                <>
                    {/* a strip that scrolls sideways on a phone; on a wide screen the cards share the row (and wrap past
                        it); the badge counts what's picked in each */}
                    <div className="-mx-2 flex snap-x gap-2 overflow-x-auto px-2 pb-1 pt-2 [scrollbar-width:none] @xl/svc:mx-0 @xl/svc:flex-wrap @xl/svc:gap-2.5 @xl/svc:overflow-visible @xl/svc:px-0">
                        {groups.map(g => {
                            const n = g.list.filter(s => picked.includes(s.id)).length;
                            const single = g.list.length === 1;
                            const on = n > 0;                          // pressed = something in it is picked
                            const open = !single && g.key === active?.key;
                            return (
                                <button key={g.key || "-"} type="button" aria-pressed={on} aria-expanded={single ? undefined : open}
                                    onClick={() => single ? onToggle(g.list[0].id) : tapList(g)}
                                    className={cn("relative flex min-h-[5.25rem] w-[5.75rem] shrink-0 snap-start flex-col items-center justify-center gap-1.5 rounded-card border px-2 py-2.5 text-center transition @xl/svc:w-auto @xl/svc:max-w-[11rem] @xl/svc:flex-[1_1_7.5rem]",
                                        on ? "border-brand-text bg-brand-soft/80 text-brand-text ring-1 ring-brand-text/40"
                                            : open ? "border-brand/25 bg-white text-ink"
                                                : "border-line bg-white text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-brand/25 hover:bg-surface-muted")}>
                                    {g.icon && <IconGlyph iconKey={g.icon} className={cn("size-6", on ? "text-brand-text" : "text-ink-muted")} />}
                                    <span className="line-clamp-2 text-[13px] font-bold leading-tight">{g.name}</span>
                                    {/* one service under another name — said under it */}
                                    {single && g.list[0].name !== g.name && <span className="line-clamp-1 text-[11px] font-medium text-ink-muted">{g.list[0].name}</span>}
                                    {n > 0 && (
                                        <span className="absolute -top-1.5 -start-1.5 grid size-6 place-items-center rounded-full bg-brand text-[11px] font-bold text-on-brand ring-2 ring-white"
                                            aria-label={tx("נבחרו {0}", { 0: n })}>
                                            {n > 1 ? n : <Check className="size-3.5" strokeWidth={3} aria-hidden />}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    {active && (
                        <div className="mt-3 rounded-card border border-line/80 bg-surface-muted/70">
                            <button type="button" onClick={() => setOpenKey(null)} aria-expanded
                                className="flex w-full items-center gap-3 rounded-card px-3.5 py-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-text">
                                {active.icon && <IconTile iconKey={active.icon} className="bg-white shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-0 @xl/svc:hidden" />}
                                <span className="min-w-0 flex-1">
                                    <span className="block font-bold text-ink">{active.name}</span>
                                    <span className="block text-xs text-ink-muted">
                                        {generalOf(active) ? tx("בחרו סוג — או השאירו רק \"{0}\"", { 0: generalOf(active)!.name }) : tx("אפשר לבחור כמה — גם מקטגוריות שונות")}
                                    </span>
                                </span>
                                <ChevronDown className="size-5 shrink-0 rotate-180 text-ink-muted" strokeWidth={ICON_STROKE} aria-hidden />
                            </button>
                            <div className="px-3 pb-3"><Options list={active.list} picked={picked} onToggle={id => pickInList(active, id)} /></div>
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
                            {/* no categories — the services themselves are the first level, so each shows its icon */}
                            <Options list={shown} picked={picked} onToggle={onToggle} iconOf={iconOf} />
                            {more > 0 && (
                                <button type="button" onClick={() => setView("all")}
                                    className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-control px-2 text-sm font-bold text-brand-text hover:bg-brand-soft">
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
                // the view now — a light shade, not a pressed button (the owner: nothing looks pressed unless tapped)
                on ? "border-brand/25 bg-brand-soft text-brand-text"
                    : "border-line bg-white text-ink-muted hover:border-line-strong hover:bg-surface-muted")}>
            <Icon className="size-4" strokeWidth={ICON_STROKE} aria-hidden />
            {children}
        </button>
    );
}

/** The services to pick; iconOf — their icons, only where they are the first level (no categories). Under a category
 *  the names alone, as the brief asks: the category has the icon */
function Options({ list, picked, onToggle, iconOf }: {
    list: PickService[]; picked: string[]; onToggle: (id: string) => void; iconOf?: (s: PickService) => IconKey | null;
}) {
    return (
        <div className="grid gap-2 @xl/svc:grid-cols-2 @4xl/svc:grid-cols-3">
            {list.map(s => <Option key={s.id} service={s} on={picked.includes(s.id)} onToggle={onToggle} icon={iconOf?.(s) ?? null} />)}
        </div>
    );
}

/** One service — a tap anywhere on the row picks it, another takes it off */
function Option({ service: s, on, onToggle, icon }: { service: PickService; on: boolean; onToggle: (id: string) => void; icon: IconKey | null }) {
    return (
        <label className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-control border px-3 py-2 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-text",
            on ? "border-brand-text bg-brand-soft/70" : "border-line bg-white hover:border-brand/25")}>
            <input type="checkbox" className="sr-only" checked={on} onChange={() => onToggle(s.id)} />
            <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-md border-2 transition",
                on ? "border-brand-text bg-brand text-on-brand" : "border-line-strong bg-white")}>
                {on && <Check className="size-3.5" strokeWidth={3} />}
            </span>
            {icon && <IconTile iconKey={icon} size="sm" />}
            <span className={cn("min-w-0 flex-1 text-[15px] font-semibold leading-snug", on ? "text-brand-text" : "text-ink")}>{s.name}</span>
            <span className="flex shrink-0 items-center gap-2 text-xs font-semibold tabular-nums text-ink-muted">
                {lengthText(s) && <span>{lengthText(s)}</span>}
                {lengthText(s) && s.price_cents > 0 && <span aria-hidden className="h-3 w-px bg-line-strong" />}
                {s.price_cents > 0 && <span className="text-ink">{money(s.price_cents)}</span>}
            </span>
        </label>
    );
}

/** Every service, a search by name, under their categories */
function AllServices({ groups, withHeadings, query, onQuery, picked, onToggle, iconOf }: {
    groups: Group[]; withHeadings: boolean; query: string; onQuery: (q: string) => void; picked: string[]; onToggle: (id: string) => void;
    iconOf?: (s: PickService) => IconKey | null;
}) {
    const q = query.trim().toLowerCase();
    const found = groups
        .map(g => ({ ...g, list: q ? g.list.filter(s => s.name.toLowerCase().includes(q) || g.name.toLowerCase().includes(q)) : g.list }))
        .filter(g => g.list.length > 0);
    return (
        <div>
            <div className="relative mb-3">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-subtle" strokeWidth={ICON_STROKE} aria-hidden />
                <input type="search" value={query} onChange={e => onQuery(e.target.value)} placeholder={tx("חיפוש שירות לפי שם...")}
                    aria-label={tx("חיפוש שירות")} className={cn(FIELD, "ps-9 font-medium")} />
            </div>
            {found.length === 0 ? (
                <p className="py-3 text-center text-sm text-ink-muted">{tx("לא נמצא שירות בשם \"{0}\"", { 0: query.trim() })}</p>
            ) : (
                <div className="space-y-3">
                    {found.map(g => {
                        return (
                            <section key={g.key || "-"}>
                                {withHeadings && (
                                    <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink-muted">
                                        {g.icon && <IconGlyph iconKey={g.icon} className="size-4 text-ink-subtle" />}
                                        {g.name}
                                        <span className="font-medium text-ink-subtle tabular-nums">({g.list.length})</span>
                                    </h4>
                                )}
                                <Options list={g.list} picked={picked} onToggle={onToggle} iconOf={iconOf} />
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
        <div className="mt-3 rounded-card border border-brand/25 bg-brand-soft/50 px-3.5 py-3">
            <div className="mb-2 text-xs font-bold text-ink-muted">{tx("השירותים שנבחרו")} <span className="tabular-nums">({chosen.length})</span></div>
            <ul className="flex flex-wrap gap-1.5">
                {chosen.map(s => (
                    <li key={s.id} className="flex items-center gap-1.5 rounded-full border border-brand/25 bg-white py-0.5 pe-0.5 ps-3 text-sm font-semibold text-ink">
                        <span>{s.name}</span>
                        {lengthText(s) && <span className="text-xs font-medium tabular-nums text-ink-muted">· {lengthText(s)}</span>}
                        <button type="button" onClick={() => onToggle(s.id)} aria-label={tx("הסרת {0}", { 0: s.name })}
                            className="grid size-7 place-items-center rounded-full text-ink-subtle transition hover:bg-danger-soft hover:text-danger">
                            <X className="size-3.5" strokeWidth={2.5} aria-hidden />
                        </button>
                    </li>
                ))}
            </ul>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-ink-muted">
                {/* a total length only when every service picked has one — otherwise it says nothing true */}
                {!varies && total > 0 && (
                    <span>{tx("משך כולל:")} <b className="tabular-nums text-ink">{durationText(total)}</b></span>
                )}
                {priced.length > 0 && (
                    <span>
                        {tx("מחיר לפי המחירון:")} <b className="tabular-nums text-ink">{money(sum)}</b>
                        {priced.length < chosen.length && <span className="text-ink-muted"> {tx("(בלי השירותים שאין להם מחיר)")}</span>}
                    </span>
                )}
                {fit && (
                    <button type="button" onClick={() => onFitEnd(fit)}
                        className="inline-flex min-h-8 items-center rounded-control px-1.5 font-bold text-brand-text underline-offset-2 hover:bg-brand-soft-strong/60 hover:underline">
                        {tx("קביעת שעת הסיום ל-{0}", { 0: fit.slice(11, 16) })}
                    </button>
                )}
            </div>
        </div>
    );
}
