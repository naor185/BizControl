"use client";

import type { LucideIcon } from "lucide-react";
import { BellRing, CalendarX2, CircleCheck, Clock, Coffee, EllipsisVertical, Hourglass, Lock, Pin, Repeat, TriangleAlert, User, Users, Wallet } from "lucide-react";
import ClientAvatar from "@/components/ClientAvatar";
import { ICON_STROKE } from "@/lib/design";
import { cn } from "@/lib/utils";
import { intl, tx } from "@/lib/i18n";
import { statusMeta } from "@/lib/appointment-status";
import { tint } from "@/components/calendar/look";
import { IconGlyph } from "@/components/serviceIcons/ServiceIcon";
import type { IconKey } from "@/lib/serviceIcons/resolve";

// A day on a phone (the owner's mockup, 2026-12-18): its appointments one under the other, full names, exact hours and
// the treatment — a week's narrow columns can't hold that. The same events the calendar shows (its filters as they are),
// the same tap (the appointment's own sheet); nothing here changes an appointment. The computer keeps its day grid.

/** One thing on the day — an event as the calendar has it */
export type DayItem = {
    id: string;
    start: Date;
    end: Date | null;
    allDay: boolean;
    title: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    props: Record<string, any>;
};

const time = (d: Date) => d.toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit", hour12: false });
const minutesOf = (it: DayItem) => it.end ? Math.max(0, Math.round((it.end.getTime() - it.start.getTime()) / 60_000)) : 0;

function initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** "7 ש' 30 דק'" */
function hoursText(min: number): string {
    const h = Math.floor(min / 60), m = min % 60;
    return h && m ? tx("{0} ש' {1} דק'", { 0: h, 1: m }) : h ? tx("{0} ש'", { 0: h }) : tx("{0} דק'", { 0: m });
}

export default function DayList({ items, onOpen, showMoney, iconFor }: {
    items: DayItem[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    onOpen: (props: Record<string, any>) => void;
    /** the day's price-list total — the owner's; a worker doesn't see the money */
    showMoney: boolean;
    /** an appointment's service icon (lib/serviceIcons) — null: none */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    iconFor: (props: Record<string, any>) => IconKey | null;
}) {
    const allDay = items.filter(i => i.allDay);
    const timed = items.filter(i => !i.allDay).sort((a, b) => a.start.getTime() - b.start.getTime());
    const appts = timed.filter(i => !i.props.isTask && !i.props.isClass && !i.props.isHoliday && !i.props.isExternalGoogle);
    const minutes = appts.reduce((n, i) => n + minutesOf(i), 0);
    // what the appointments come to by their prices (the price list's, or what was set) — expected, never "paid"
    const expected = appts.reduce((n, i) => n + (Number(i.props.total_price_cents) || 0), 0);
    const money = (c: number) => `₪${Math.round(c / 100).toLocaleString(intl())}`;

    return (
        <div className="h-full overflow-y-auto overscroll-contain px-2.5 pb-28 pt-2.5">
            {/* the day in three numbers */}
            <div className={cn("mb-2.5 grid gap-2", showMoney && expected > 0 ? "grid-cols-3" : "grid-cols-2")}>
                <Pill icon={User}>{appts.length === 1 ? tx("תור אחד") : tx("{0} תורים", { 0: appts.length })}</Pill>
                <Pill icon={Clock}>{minutes > 0 ? hoursText(minutes) : "—"}</Pill>
                {showMoney && expected > 0 && <Pill icon={Wallet} title={tx("לפי מחירי התורים — צפוי, לא שולם")}>{money(expected)}</Pill>}
            </div>

            {/* the day's all-day things — a holiday, a task without hours */}
            {allDay.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-1.5">
                    {allDay.map(i => (
                        <button key={i.id} type="button" onClick={() => onOpen(i.props)}
                            className="inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink">
                            <span className="truncate">{i.title}</span>
                        </button>
                    ))}
                </div>
            )}

            {timed.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-line bg-surface-muted/60 px-4 py-10 text-center">
                    <CalendarX2 className="size-7 text-ink-subtle" strokeWidth={ICON_STROKE} aria-hidden />
                    <p className="text-sm font-semibold text-ink-muted">{tx("אין תורים ביום הזה")}</p>
                    <p className="text-xs text-ink-muted">{tx("לתור חדש — הכפתור + למטה")}</p>
                </div>
            ) : (
                <ul className="flex flex-col gap-2">
                    {timed.map(i => (
                        <li key={i.id}>
                            {i.props.isTask || i.props.isClass ? <Other item={i} onOpen={onOpen} />
                                : <Appointment item={i} onOpen={onOpen} icon={iconFor(i.props)} />}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function Pill({ icon: Icon, title, children }: { icon: LucideIcon; title?: string; children: React.ReactNode }) {
    return (
        <div title={title} className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-control border border-line bg-white px-2 text-sm font-bold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <Icon className="size-4 shrink-0 text-ink-muted" strokeWidth={ICON_STROKE} aria-hidden />
            <span className="truncate tabular-nums">{children}</span>
        </div>
    );
}

/** An appointment: the client and the treatment, its icon, the hours and length — and its deposit / payment */
function Appointment({ item: i, onOpen, icon }: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    item: DayItem; onOpen: (props: Record<string, any>) => void; icon: IconKey | null;
}) {
    const p = i.props;
    const accent: string = p.isExternalGoogle ? "#64748b" : (p.accent || "#3b82f6");
    const client: string = p.client_name || (p.isExternalGoogle ? "" : tx("ללא לקוח"));
    const service: string = p.isExternalGoogle ? p.title : [p.title, p.artist_name].filter(Boolean).join(" · ");
    const paid = Number(p.paid_cents) || 0;
    const remaining = p.remaining_cents ?? null;
    const deposit = p.deposit_amount_cents > 0 && !p.payment_verified_at && p.status === "scheduled"
        ? (p.payment_sent_at ? "reported" : "waiting") : null;
    const chips: { icon: LucideIcon; text: string; look: string }[] = [];
    if (deposit === "waiting") chips.push({ icon: Hourglass, text: tx("ממתין למקדמה"), look: "border-warning/25 bg-warning-soft text-warning" });
    if (deposit === "reported") chips.push({ icon: BellRing, text: tx("מקדמה לאישור"), look: "border-brand/25 bg-brand-soft text-brand-text" });
    if (paid > 0 && remaining !== null && remaining <= 0) chips.push({ icon: CircleCheck, text: tx("שולם"), look: "border-success/25 bg-success-soft text-success" });
    else if (paid > 0) chips.push({ icon: Wallet, text: tx("שולם חלקית"), look: "border-warning/25 bg-warning-soft text-warning" });
    if (p.status && p.status !== "scheduled") chips.push({ icon: TriangleAlert, text: statusMeta(p.status).label, look: "border-line bg-surface-muted text-ink" });
    const min = minutesOf(i);

    return (
        <button type="button" onClick={() => onOpen(p)}
            className="relative flex min-h-[78px] w-full items-center gap-2.5 overflow-hidden rounded-card border py-2 pe-3 ps-1.5 text-start shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition active:scale-[0.99]"
            style={{ background: tint(accent, 0.07), borderColor: tint(accent, 0.38) }}>
            <span aria-hidden className="absolute inset-y-0 end-0 w-1" style={{ background: accent }} />
            <EllipsisVertical className="size-5 shrink-0 text-ink-subtle" strokeWidth={ICON_STROKE} aria-hidden />
            {client && (
                <ClientAvatar clientId={p.client_id} version={p.client_avatar_version} name={client}
                    className="flex size-11 bg-white text-sm font-extrabold ring-1 ring-ink-subtle/5" style={{ color: accent }} />
            )}
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold leading-snug text-ink">{client || service}</span>
                {client && <span className="block truncate text-[13px] leading-snug text-ink-muted">{service}</span>}
                {chips.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                        {chips.map(c => { const C = c.icon; return (
                            <span key={c.text} className={cn("inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[11px] font-bold", c.look)}>
                                <C className="size-3 shrink-0" aria-hidden />{c.text}
                            </span>
                        ); })}
                    </span>
                )}
            </span>
            {icon && <IconGlyph iconKey={icon} className="size-6 shrink-0" />}
            <span aria-hidden className="h-12 w-px shrink-0 bg-line" />
            <span className="flex w-[3.25rem] shrink-0 flex-col items-center text-center tabular-nums leading-tight">
                <span className="text-[15px] font-extrabold text-ink">{time(i.start)}</span>
                {i.end && <span className="text-[13px] font-semibold text-ink-muted">{time(i.end)}</span>}
                {min > 0 && <span className="text-[11px] text-ink-muted">({tx("{0} דק'", { 0: min })})</span>}
            </span>
        </button>
    );
}

/** A task or a group class on the day — a quieter row */
function Other({ item: i, onOpen }: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    item: DayItem; onOpen: (props: Record<string, any>) => void;
}) {
    const p = i.props;
    const Icon = p.isClass ? Users : p.done ? CircleCheck : p.overdue ? TriangleAlert : p.kind === "break" ? Coffee : p.locks ? Lock : p.is_recurring ? Repeat : Pin;
    const accent: string = p.accent || "#8b5cf6";
    return (
        <button type="button" onClick={() => onOpen(p)}
            className="flex w-full items-center gap-2.5 rounded-control border border-dashed px-3 py-2 text-start"
            style={{ background: tint(accent, 0.06), borderColor: tint(accent, 0.45) }}>
            <Icon className="size-4 shrink-0" style={{ color: accent }} strokeWidth={ICON_STROKE} aria-hidden />
            <span className={cn("min-w-0 flex-1 truncate text-sm font-semibold text-ink", p.done && "line-through")}>
                {p.isClass ? `${i.title} · ${p.booked}/${p.capacity}` : `${p.title ?? i.title}${p.assignee_name ? ` · ${p.assignee_name}` : ""}`}
            </span>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-muted">{time(i.start)}{i.end ? `–${time(i.end)}` : ""}</span>
        </button>
    );
}
