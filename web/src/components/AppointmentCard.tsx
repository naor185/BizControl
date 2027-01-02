import { BellRing, CalendarDays, CircleCheck, CircleX, Footprints, Hourglass, TriangleAlert, Wallet } from "lucide-react";
import { statusMeta } from "@/lib/appointment-status";
import { EventShell } from "@/components/calendar/look";
import ClientAvatar from "@/components/ClientAvatar";

import { tx, intl } from "@/lib/i18n";
// Compact, info-first calendar-event card: client, time, service, staff,
// status — everything else (notes, full payment breakdown) only shows up once
// the appointment is opened, not crammed into the calendar grid.
// Since 2026-12-18 (the owner's mockup) a light card in the block's own colour (components/calendar/look EventShell):
// the time, the client, the service · the worker, a pending deposit as a chip. As much as the block's height holds —
// a short appointment shows less, a long one more, never more than fits; the full details are a hover (title) or a tap
// away. The block's place and height are FullCalendar's, by its start and end — unchanged.
interface AppointmentCardProps {
    // may be missing: the placeholder FullCalendar draws while a free time is picked (selectMirror) has no appointment
    // behind it — no title, no client; it crashed the whole calendar (2026-12-20, "t.split")
    timeText?: string | null;
    title?: string | null;
    clientName?: string | null;
    clientId?: string | null;
    clientAvatarVersion?: string | null;
    artistName?: string | null;
    status: string;
    paidCents?: number;
    remainingCents?: number | null;
    /** a deposit still to approve: "waiting" — not paid yet; "reported" — the client says they paid (the payment page) */
    deposit?: "waiting" | "reported" | null;
    depositCents?: number;
    isWalkIn?: boolean;
    isExternalGoogle?: boolean;
    /** the block's colour — the worker's, or the status's (unchanged: app/calendar's events) */
    accent: string;
    /** the month view: one line */
    inMonth?: boolean;
    /** the service's icon (lib/serviceIcons) — shown on a narrow block when it's tall enough; null: none */
    icon?: React.ReactNode;
}

/** "10:00 - 14:00" → "10:00": what a narrow block shows */
export function startOfTimeText(timeText: string | null | undefined): string {
    return String(timeText ?? "").split(/\s+[-–]\s+/)[0];
}

function initials(name: string): string {
    const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export default function AppointmentCard({
    timeText: rawTime, title: rawTitle, clientName: rawClient, clientId, clientAvatarVersion, artistName, status,
    paidCents = 0, remainingCents = null, deposit = null, depositCents = 0, isWalkIn, isExternalGoogle,
    accent, inMonth = false, icon = null,
}: AppointmentCardProps) {
    const timeText = String(rawTime ?? "");
    const title = String(rawTitle ?? "");
    const clientName = String(rawClient ?? "");
    if (isExternalGoogle) {
        return (
            <EventShell accent="#64748b" fit={inMonth ? "auto" : "fill"} title={title}>
                <div className="flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold">
                    <CalendarDays className="h-3 w-3 shrink-0 text-ink-muted" aria-hidden /><span className="truncate">{title}</span>
                </div>
            </EventShell>
        );
    }

    const isFullyPaid = paidCents > 0 && remainingCents !== null && remainingCents <= 0;
    const isPartiallyPaid = paidCents > 0 && (remainingCents === null || remainingCents > 0);
    const meta = statusMeta(status);
    const startText = startOfTimeText(timeText);
    const service = [title, artistName].filter(Boolean).join(" · ");
    const money = (c: number) => `₪${(c / 100).toLocaleString(intl())}`;
    // the whole of it, for a hover — what a short block can't show
    const full = [timeText, clientName, service, status !== "scheduled" ? meta.label : ""].filter(Boolean).join(" · ");

    // the small marks: a deposit to approve, the payment, a status other than "scheduled"
    const depositMark = deposit === "reported"
        ? <span key="dep" title={tx("הלקוח דיווח ששילם מקדמה — לאישור")} className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-brand text-on-brand"><BellRing className="h-2.5 w-2.5" aria-hidden /></span>
        : deposit === "waiting"
            ? <span key="dep" title={tx("ממתין למקדמה")}><Hourglass className="h-3.5 w-3.5 text-warning" aria-hidden /></span>
            : null;
    const paidMark = isFullyPaid
        ? <span key="paid" title={tx("שולם")}><CircleCheck className="h-3.5 w-3.5 text-success" aria-hidden /></span>
        : isPartiallyPaid
            ? <span key="paid" title={tx("שולם חלקית")}><Wallet className="h-3.5 w-3.5 text-warning" aria-hidden /></span>
            : null;
    const StatusIcon = status === "done" ? CircleCheck : status === "canceled" ? CircleX : status === "no_show" ? TriangleAlert : null;
    const statusFg = status === "done" ? "text-success" : status === "canceled" ? "text-danger" : "text-warning";
    const statusMark = StatusIcon && !(status === "done" && isFullyPaid)
        ? <span key="st" title={meta.label}><StatusIcon className={`h-3.5 w-3.5 ${statusFg}`} aria-hidden /></span> : null;
    const walkIn = isWalkIn ? <Footprints className="me-0.5 inline h-3 w-3 align-[-2px] text-ink-muted" aria-label={tx("לקוח מזדמן")} /> : null;

    if (inMonth) {
        return (
            <EventShell accent={accent} fit="auto" title={full}>
                <div className="flex items-center gap-1 px-1.5 py-0.5 text-[11px] leading-tight">
                    <span className="shrink-0 font-semibold tabular-nums text-ink">{startText}</span>
                    {clientAvatarVersion && !isWalkIn && <ClientAvatar clientId={clientId} version={clientAvatarVersion} name={clientName}
                        className="size-4 flex text-[8px] @max-[4rem]:hidden" />}
                    <span className="min-w-0 truncate font-bold">{walkIn}{clientName}</span>
                    <span className="ms-auto flex shrink-0 items-center gap-0.5">{depositMark}{paidMark}{statusMark}</span>
                </div>
            </EventShell>
        );
    }

    // As much as the block's height holds — it asks its own height (EventShell is a container of its size), so a row
    // that has no room goes whole instead of being cut through its letters: under 2.6rem the client joins the time on
    // one line; under 4rem no service line; the client's initials from 4.5rem; a pending deposit as a chip from 6rem
    // (a mark beside the time below that)
    const chip = deposit
        ? (deposit === "waiting"
            ? <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-warning/25 bg-white/90 px-2 py-0.5 text-[11px] font-bold text-warning" title={tx("ממתין למקדמה")}>
                  <Hourglass className="h-3 w-3 shrink-0" aria-hidden /><span className="truncate">{depositCents > 0 ? tx("מקדמה {0}", { 0: money(depositCents) }) : tx("ממתין למקדמה")}</span>
              </span>
            : <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-brand/25 bg-white/90 px-2 py-0.5 text-[11px] font-bold text-brand-text" title={tx("הלקוח דיווח ששילם מקדמה — לאישור")}>
                  <BellRing className="h-3 w-3 shrink-0" aria-hidden /><span className="truncate">{tx("מקדמה לאישור")}</span>
              </span>)
        : null;

    // A narrow block — a whole week on a phone, or two appointments side by side (the owner's mockup, 2026-12-18): one
    // centred line each, cut with "…" and never between letters — the first name (initials when very narrow), the
    // treatment, the start — as many as its height holds; the service's icon on top when there's room. A dot in the
    // corner keeps the deposit / payment in sight at any size. The full details are a tap away.
    const firstName = clientName.trim().split(/\s+/)[0] ?? "";
    const parts = title.split(" + ");
    const shortService = parts.length > 1 ? `${parts[0]} +${parts.length - 1}` : title;
    const dot = deposit === "waiting" ? { c: "bg-warning", t: tx("ממתין למקדמה") }
        : deposit === "reported" ? { c: "bg-brand", t: tx("הלקוח דיווח ששילם מקדמה — לאישור") }
            : isFullyPaid ? { c: "bg-success", t: tx("שולם") }
                : isPartiallyPaid ? { c: "bg-warning", t: tx("שולם חלקית") } : null;
    const narrow = (
        <div className="relative hidden h-full w-full flex-col items-center gap-px overflow-hidden px-0.5 py-1 text-center leading-tight @max-[6rem]:flex [@container(max-height:1.6rem)]:justify-center [@container(max-height:1.6rem)]:py-0">
            {clientAvatarVersion && !isWalkIn ? <ClientAvatar clientId={clientId} version={clientAvatarVersion} name={clientName}
                className="size-5 flex text-[9px] [@container(max-height:4.4rem)]:hidden @max-[2.25rem]:hidden" />
                : icon && <span className="mb-px text-brand-text [@container(max-height:4.4rem)]:hidden @max-[2.25rem]:hidden">{icon}</span>}
            <span className="w-full truncate text-[11px] font-bold text-ink @max-[2.25rem]:hidden">{walkIn}{firstName}</span>
            <span className="hidden w-full truncate text-[10px] font-bold text-ink @max-[2.25rem]:block">{initials(clientName)}</span>
            <span className="w-full truncate text-[10px] text-ink-muted [@container(max-height:3.3rem)]:hidden">{shortService}</span>
            <span className="w-full truncate text-[10px] font-semibold tabular-nums text-ink-muted [@container(max-height:1.6rem)]:hidden @max-[2.25rem]:hidden">{startText}</span>
            {dot && <span title={dot.t} className={`absolute end-0.5 top-0.5 size-1.5 rounded-full ring-1 ring-white ${dot.c}`} />}
        </div>
    );

    return (
        // A wide block (a computer's week or day) — as before: the time, the client, the service · the worker, the marks;
        // a narrow one (under 6rem) draws `narrow` above instead.
        <EventShell accent={accent} title={full}>
            {narrow}
            <div className="flex h-full w-full flex-col gap-px overflow-hidden px-1.5 py-1 md:px-2 md:py-1.5 @max-[6rem]:hidden [@container(max-height:2.6rem)]:py-0.5 [@container(max-height:1.3rem)]:py-0 @max-[1.75rem]:[writing-mode:vertical-rl] @max-[1.75rem]:rotate-180 @max-[1.75rem]:px-0">
                {/* a quarter of an hour is barely a line high — smaller letters, no gap, so it reads whole */}
                <div className="flex min-w-0 items-center gap-1 text-[12px] leading-tight [@container(max-height:1.3rem)]:text-[10px] [@container(max-height:1.3rem)]:leading-none @max-[3.5rem]:text-[9px]">
                    <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-ink">
                        <span className="@max-[6rem]:hidden [@container(max-height:2.6rem)]:hidden">{timeText}</span>
                        <span className="hidden @max-[6rem]:inline [@container(max-height:2.6rem)]:inline">{startText}</span>
                    </span>
                    <span className="hidden min-w-0 truncate font-bold text-ink [@container(max-height:2.6rem)]:inline @max-[6rem]:hidden">{walkIn}{clientName}</span>
                    <span className="ms-auto flex shrink-0 items-center gap-0.5 @max-[6rem]:hidden">
                        {chip ? <span className="contents [@container(min-height:6rem)]:hidden">{depositMark}</span> : depositMark}{paidMark}{statusMark}
                    </span>
                    {clientName && !isWalkIn && (
                        <ClientAvatar clientId={clientId} version={clientAvatarVersion} name={clientName}
                            className="hidden size-6 border bg-white text-[10px] [@container(min-height:4.5rem)]:flex @max-[8.5rem]:hidden"
                            style={{ color: accent, borderColor: "rgba(15,23,42,0.08)" }} />
                    )}
                </div>
                <div className="min-w-0 truncate text-[13px] font-bold leading-tight text-ink [@container(max-height:2.6rem)]:hidden @max-[6rem]:whitespace-normal @max-[6rem]:break-words @max-[6rem]:text-[11px] @max-[3.5rem]:text-[9px]">
                    {walkIn}{clientName}
                </div>
                {service && (
                    <div className="min-w-0 truncate text-[12px] leading-tight text-ink-muted [@container(max-height:4rem)]:hidden @max-[6rem]:whitespace-normal @max-[6rem]:break-words @max-[6rem]:text-[10px] @max-[3.5rem]:text-[8.5px]">
                        {service}
                    </div>
                )}
                {chip && <div className="mt-auto hidden min-w-0 pt-1 [@container(min-height:6rem)]:flex @max-[6rem]:hidden">{chip}</div>}
            </div>
        </EventShell>
    );
}
