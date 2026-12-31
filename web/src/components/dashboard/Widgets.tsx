"use client";

// לוח בקרה's widgets (the owner's mockup, 2026-12-18) — today's appointments, the money of the last 30 days, the
// latest leads. Their numbers come from GET /api/dashboard/overview (the business's own data, nothing made up).
import { useState } from "react";
import Link from "next/link";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
    CalendarDays, ChartColumn, Camera, CircleCheck, Compass, Gem, MessageCircle, Music2, PencilLine, Search, ThumbsUp, Users,
    type LucideIcon,
} from "lucide-react";
import { ICON_STROKE } from "@/lib/design";
import { intl, tx } from "@/lib/i18n";
import { srcOf } from "@/components/LeadsContent";
import { Change, Initials, Widget, WidgetButton, ils } from "./ui";

export type TodayAppt = {
    id: string; starts_at: string; ends_at: string | null; title: string; status: string; client_name: string;
    artist_name: string; deposit_pending: boolean;
};
export type RecentLead = {
    id: string; name: string; source: string; status: string; service_interest: string | null; created_at: string; seen: boolean;
};

const time = (iso: string) => new Date(iso).toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" });

// ── today's appointments ──
const SHOWN = 5;

export function TodayAppointments({ list }: { list: TodayAppt[] }) {
    // the worker's name only when today has more than one
    const manyArtists = new Set(list.map(a => a.artist_name)).size > 1;
    return (
        // the count is in the card above (תורים היום) — not said twice (the owner, 2026-12-18)
        <Widget title={tx("תורים היום")} icon={CalendarDays}>
            {list.length === 0 ? (
                // a calendar free today — a short note and the way to the calendar, no big empty card
                <div className="flex items-center gap-3 rounded-control bg-canvas px-3 py-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft">
                        <CalendarDays className="h-5 w-5 text-brand-text" strokeWidth={ICON_STROKE} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-ink">{tx("אין תורים להיום")}</span>
                        <span className="block text-xs text-ink-muted">{tx("היומן שלך פנוי כרגע.")}</span>
                    </span>
                </div>
            ) : (
                <ul className="flex-1 divide-y divide-line">
                    {list.slice(0, SHOWN).map(a => {
                        const state = a.status === "done"
                            ? { dot: "bg-line-strong", label: tx("בוצע") }
                            : a.deposit_pending ? { dot: "bg-warning", label: tx("ממתין למקדמה") }
                            : { dot: "bg-success", label: tx("מתוכנן") };
                        return (
                            <li key={a.id}>
                                {/* opens the appointment itself in the calendar */}
                                <Link href={`/calendar?appt=${a.id}`}
                                    className="flex items-center gap-3 rounded-control px-1.5 py-2.5 transition-colors hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40">
                                    <span className="shrink-0 rounded-control bg-brand-soft px-2 py-1 text-sm font-bold tabular-nums text-brand-text" dir="ltr">{time(a.starts_at)}</span>
                                    <Initials name={a.client_name} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-bold text-ink">{a.client_name}</span>
                                        <span className="block truncate text-xs text-ink-muted">
                                            {a.title}{manyArtists && a.artist_name ? ` · ${a.artist_name}` : ""}
                                        </span>
                                    </span>
                                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${state.dot}`} title={state.label} />
                                    <span className="sr-only">{state.label}</span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}
            {list.length > SHOWN && (
                <p className="pt-2 text-center text-xs font-semibold text-ink-muted">
                    {list.length - SHOWN === 1 ? tx("ועוד תור אחד") : tx("ועוד {0} תורים", { 0: list.length - SHOWN })}
                </p>
            )}
            <WidgetButton href="/calendar" solid>{list.length === 0 ? tx("פתיחת היומן") : tx("לצפייה מלאה ביומן")}</WidgetButton>
        </Widget>
    );
}

// ── the money: this month (from its 1st), or the last 30 days ──
const shortIls = (n: number) => (n >= 1000 ? `₪${Math.round(n / 100) / 10}K` : `₪${n}`);
type Day = { date: string; cents: number };

/** The month's figure is in the card above (הכנסות החודש) — the chart shows how it came in day by day; "30 ימים
 *  אחרונים" is another stretch, so its own total shows with it (the owner, 2026-12-18). */
export function RevenueChart({ monthDays, days30, total30, change30 }: {
    monthDays: Day[]; days30: Day[]; total30: number; change30: number | null;
}) {
    const [period, setPeriod] = useState<"month" | "30">("month");
    const shown = period === "month" ? monthDays : days30;
    const data = shown.map(d => ({ date: d.date, ils: Math.round(d.cents / 100) }));
    const last = data.length - 1;
    // a tick every five days, the last day always
    const ticks = data.filter((_, i) => (last - i) % 5 === 0).map(d => d.date);
    const dm = (iso: string) => {
        const [, m, d] = iso.split("-");
        return `${Number(d)}/${Number(m)}`;
    };
    const day = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00`).toLocaleDateString(intl(), opts);
    const range = data.length === 0 ? "" : period === "month"
        ? tx("{0} – {1}", { 0: day(data[0].date, { day: "numeric" }), 1: day(data[last].date, { day: "numeric", month: "long", year: "numeric" }) })
        : tx("{0} – {1}", { 0: day(data[0].date, { day: "numeric", month: "short" }), 1: day(data[last].date, { day: "numeric", month: "short", year: "numeric" }) });
    const empty = shown.every(d => d.cents === 0);
    const tab = (value: "month" | "30", label: string) => (
        <button type="button" role="radio" aria-checked={period === value} onClick={() => setPeriod(value)}
            className={`rounded-control px-2.5 py-1 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40 ${
                period === value ? "bg-surface text-brand-text shadow-raised" : "text-ink-muted hover:text-ink"}`}>
            {label}
        </button>
    );
    return (
        <Widget title={period === "month" ? tx("הכנסות החודש") : tx("הכנסות — 30 ימים אחרונים")} icon={ChartColumn}
            side={
                <div role="radiogroup" aria-label={tx("תקופה")} className="flex shrink-0 gap-0.5 rounded-control bg-surface-muted p-0.5">
                    {tab("month", tx("החודש"))}{tab("30", tx("30 ימים אחרונים"))}
                </div>
            }>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-xs font-semibold text-ink-muted">{range}</span>
                {period === "30" && (
                    <>
                        <span className="text-lg font-black tabular-nums text-ink" dir="ltr">{ils(total30)}</span>
                        <Change pct={change30} label={tx("לעומת 30 הימים שלפני")} />
                    </>
                )}
            </div>
            <figure className="relative mt-2 min-h-[220px]" dir="ltr"
                aria-label={period === "month" ? tx("הכנסות החודש, יום אחר יום — {0}", { 0: range }) : tx("הכנסות ב-30 הימים האחרונים: {0}", { 0: ils(total30) })}>
                <ResponsiveContainer width="100%" height={220}>
                    <AreaChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                        <defs>
                            <linearGradient id="dash-revenue-fill" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="var(--primary-text)" stopOpacity={0.28} />
                                <stop offset="100%" stopColor="var(--primary-text)" stopOpacity={0.02} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid vertical={false} stroke="#E2E8F0" strokeDasharray="3 3" />
                        <XAxis dataKey="date" ticks={ticks} tickFormatter={dm} tickLine={false} axisLine={false}
                            tick={{ fontSize: 11, fill: "#64748B" }} />
                        <YAxis tickFormatter={shortIls} tickLine={false} axisLine={false} width={52}
                            tick={{ fontSize: 11, fill: "#64748B" }} allowDecimals={false} />
                        <Tooltip
                            formatter={(v) => [ils(Number(v) * 100), tx("הכנסות")]}
                            labelFormatter={(l) => day(String(l), { weekday: "short", day: "numeric", month: "numeric" })}
                            contentStyle={{ fontSize: 12, borderRadius: 10, border: "1px solid #E2E8F0" }} />
                        <Area type="monotone" dataKey="ils" stroke="var(--primary-text)" strokeWidth={2.5} fill="url(#dash-revenue-fill)"
                            isAnimationActive={false} activeDot={{ r: 5, strokeWidth: 2, stroke: "#fff" }}
                            dot={(p: { cx?: number; cy?: number; index?: number }) => p.index === last && p.cx !== undefined && p.cy !== undefined
                                ? <circle key="last" cx={p.cx} cy={p.cy} r={5} fill="#fff" stroke="var(--primary-text)" strokeWidth={2.5} />
                                : <circle key={`d${p.index}`} r={0} />} />
                    </AreaChart>
                </ResponsiveContainer>
                {empty && (
                    <figcaption className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <span className="rounded-control bg-surface/90 px-3 py-1.5 text-sm text-ink-muted">
                            {period === "month" ? tx("עוד אין הכנסות החודש") : tx("עוד אין הכנסות ב-30 הימים האחרונים")}
                        </span>
                    </figcaption>
                )}
            </figure>
        </Widget>
    );
}

// ── what was paid with club points this month ──
export type ClubMonth = { points_cents: number; with_points_cents: number };

/** Two separate sums — the money that came in, and with what was paid in points (the owner, 2026-12-31). */
export function ClubPoints({ club, moneyCents }: { club: ClubMonth; moneyCents: number }) {
    const row = (label: string, cents: number, note?: string) => (
        <div className="flex items-baseline justify-between gap-3 py-2.5">
            <dt className="min-w-0 text-sm text-ink">{label}{note && <span className="block text-xs text-ink-muted">{note}</span>}</dt>
            <dd className="shrink-0 text-lg font-black tabular-nums text-ink" dir="ltr">{ils(cents)}</dd>
        </div>
    );
    return (
        <Widget title={tx("נקודות מועדון החודש")} icon={Gem}>
            <dl className="divide-y divide-line">
                {row(tx("נוצלו בנקודות"), club.points_cents)}
                {row(tx("הכנסות בלי הנקודות"), moneyCents, tx("כסף שנכנס בפועל"))}
                {row(tx("הכנסות עם הנקודות"), club.with_points_cents)}
            </dl>
        </Widget>
    );
}

// ── the latest leads ──
const SOURCE_ICON: Record<string, { icon: LucideIcon; tone: string }> = {
    whatsapp:  { icon: MessageCircle, tone: "bg-success-soft text-success" },
    instagram: { icon: Camera,        tone: "bg-brand-soft text-brand-text" },
    facebook:  { icon: ThumbsUp,      tone: "bg-brand-soft text-brand-text" },
    tiktok:    { icon: Music2,        tone: "bg-surface-muted text-ink" },
    google:    { icon: Search,        tone: "bg-brand-soft text-brand-text" },
    bizfind:   { icon: Compass,       tone: "bg-brand-soft text-brand-text" },
    manual:    { icon: PencilLine,    tone: "bg-surface-muted text-ink-muted" },
};

function when(iso: string): string {
    const d = new Date(iso), now = new Date();
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === now.toDateString()) return time(iso);
    if (d.toDateString() === yesterday.toDateString()) return tx("אתמול");
    return d.toLocaleDateString(intl(), { day: "numeric", month: "numeric" });
}

export function RecentLeads({ leads, unseen, onAll }: { leads: RecentLead[]; unseen: number; onAll: () => void }) {
    return (
        <Widget title={tx("לידים אחרונים")} icon={Users}
            side={unseen > 0 && (
                <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold text-white" style={{ background: "var(--accent)" }}>
                    {unseen} {unseen === 1 ? tx("חדש") : tx("חדשים")}
                </span>
            )}>
            {leads.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
                    <CircleCheck className="h-8 w-8 text-ink-subtle" strokeWidth={ICON_STROKE} aria-hidden />
                    <p className="text-sm text-ink-muted">{tx("עוד אין לידים")}</p>
                </div>
            ) : (
                <ul className="flex-1 divide-y divide-line">
                    {leads.map(l => {
                        const s = SOURCE_ICON[l.source] ?? SOURCE_ICON.manual;
                        return (
                            <li key={l.id}>
                                <button type="button" onClick={onAll}
                                    className="flex w-full items-center gap-3 rounded-control px-1.5 py-2.5 text-start transition-colors hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40">
                                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${s.tone}`}>
                                        <s.icon className="h-[18px] w-[18px]" strokeWidth={ICON_STROKE} aria-hidden />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-center gap-1.5">
                                            <span className="truncate text-sm font-bold text-ink">{l.name}</span>
                                            {!l.seen && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--accent)" }} title={tx("חדש")} />}
                                        </span>
                                        <span className="block truncate text-xs text-ink-muted">
                                            {srcOf(l.source).label}{l.service_interest ? ` · ${l.service_interest}` : ""}
                                        </span>
                                    </span>
                                    <span className="shrink-0 text-xs tabular-nums text-ink-muted" dir="ltr">{when(l.created_at)}</span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
            <WidgetButton onClick={onAll}>{tx("לכל הלידים")}</WidgetButton>
        </Widget>
    );
}
