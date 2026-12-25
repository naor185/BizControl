"use client";

import type { EventInput } from "@fullcalendar/core";
import { toLocalDateStr } from "@/lib/format";
import { intl, tx } from "@/lib/i18n";
import { tint } from "./look";
import { statusMeta } from "@/lib/appointment-status";

type AppointmentProps = {
    client_name?: string | null;
    title?: string | null;
    artist_name?: string | null;
    accent?: string;
    status?: string;
    isExternalGoogle?: boolean;
    deposit_amount_cents?: number; payment_verified_at?: string | null; payment_sent_at?: string | null;
    paid_cents?: number; remaining_cents?: number | null;
};
export type OverlapMember = {
    id: string; start: string; end: string; title: string; extendedProps: AppointmentProps;
};

/** A display-only projection. Never modify an appointment's times, source ID or editability in the data store.
 * Half-open intervals: adjacent appointments are not overlaps. Keep cross-day and external events intact. */
export function mobileOverlapEvents<T extends OverlapMember>(appointments: T[]): EventInput[] {
    const days = new Map<string, T[]>();
    const output: EventInput[] = [];
    for (const event of appointments) {
        const s = new Date(event.start), e = new Date(event.end);
        if (event.extendedProps.isExternalGoogle || !Number.isFinite(s.getTime()) || !Number.isFinite(e.getTime())
            || e <= s || toLocalDateStr(s) !== toLocalDateStr(e)) {
            output.push(event); continue;
        }
        const day = toLocalDateStr(s);
        const list = days.get(day) ?? [];
        list.push(event); days.set(day, list);
    }
    for (const day of days.values()) {
        const sorted = [...day].sort((a,b) => +new Date(a.start) - +new Date(b.start) || a.id.localeCompare(b.id));
        let members: T[] = [], end = 0;
        const flush = () => {
            if (members.length === 1) output.push(members[0]);
            else if (members.length > 1) {
                const first = members[0];
                const last = members.reduce((a,b) => +new Date(a.end) >= +new Date(b.end) ? a : b);
                output.push({
                    id: "overlap-" + members.map(m=>m.id).join("-"),
                    title: tx("{0} תורים במקביל", {0:members.length}),
                    start: first.start, end: last.end, backgroundColor:"transparent", borderColor:"transparent",
                    classNames:["bc-block","bc-overlap"], editable:false, startEditable:false, durationEditable:false,
                    extendedProps:{overlapMembers:members},
                });
            }
            members=[];end=0;
        };
        for(const event of sorted){
            const start=+new Date(event.start);
            if(members.length && start>=end) flush();
            members.push(event);end=Math.max(end,+new Date(event.end));
        }
        flush();
    }
    return output;
}

export const overlapTime = (iso: string) => new Date(iso).toLocaleTimeString(intl(),{hour:"2-digit",minute:"2-digit",hour12:false});
const memberName = (m:OverlapMember) => m.extendedProps.client_name || tx("ללא לקוח");

/** Keep every card readable even for short overlapping appointments. The slot scale
 * is changed only for the mobile week; the original appointment timestamps remain intact. */
export function mobileStackSlotHeight(events: EventInput[]): number {
    let slotHeight = 40;
    for (const e of events) {
        const members = e.extendedProps?.overlapMembers as OverlapMember[] | undefined;
        if (!members?.length) continue;
        const minutes = (Math.max(...members.map(m=>+new Date(m.end))) - Math.min(...members.map(m=>+new Date(m.start)))) / 60000;
        if (minutes > 0) slotHeight = Math.max(slotHeight, Math.ceil(30 * members.length * 46 / minutes));
    }
    return slotHeight;
}
export default function OverlapCard({ members, onSelect }: { members: OverlapMember[]; onSelect: (member: OverlapMember) => void }) {
    return (
        <div data-stacked-appointments className="flex h-full w-full flex-col gap-0.5">
            {members.map(m => {
                const p = m.extendedProps;
                const name = memberName(m);
                const accent = p.accent || "#3b82f6";
                const time = overlapTime(m.start) + "–" + overlapTime(m.end);
                const paid = !!p.paid_cents && p.remaining_cents != null && p.remaining_cents <= 0;
                const waiting = !!p.deposit_amount_cents && !p.payment_verified_at && p.status === "scheduled";
                const partial = !!p.paid_cents && !paid;
                const mark = waiting ? "#d97706" : paid ? "#16a34a" : partial ? "#d97706" : null;
                const label = [name,time,p.title,p.artist_name,p.status && p.status !== "scheduled" ? statusMeta(p.status).label : "",waiting ? tx("ממתין למקדמה") : paid ? tx("שולם") : partial ? tx("שולם חלקית") : ""].filter(Boolean).join(" · ");
                return <button type="button" key={m.id} data-stacked-appointment={m.id}
                    aria-label={label} title={label}
                    onClick={e => { e.preventDefault(); e.stopPropagation(); onSelect(m); }}
                    className="relative flex min-h-[44px] min-w-0 flex-1 flex-col justify-center overflow-hidden rounded-[8px] border text-center text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                    style={{backgroundColor:tint(accent,.14),borderColor:tint(accent,.42),boxShadow:"0 0 0 1px #fff, 0 1px 2px rgba(15,23,42,.06)"}}>
                    <span aria-hidden className="absolute inset-y-0 start-0 w-[3px]" style={{backgroundColor:accent}} />
                    {mark && <span aria-hidden className="absolute end-0.5 top-0.5 size-1.5 rounded-full ring-1 ring-white" style={{backgroundColor:mark}} />}
                    <span className="w-full ps-[3px] pe-px text-[11px] font-bold leading-tight [overflow-wrap:anywhere]">{name.trim().split(/\s+/)[0]}</span>
                    <span className="w-full ps-[3px] pe-px text-[10px] font-semibold tabular-nums leading-tight text-ink-muted" dir="ltr">{overlapTime(m.start)}</span>
                    <span className="w-full ps-[3px] pe-px text-[10px] tabular-nums leading-tight text-ink-muted" dir="ltr">–{overlapTime(m.end)}</span>
                    <span className="hidden w-full truncate px-1 text-[10px] text-ink-muted sm:block">{p.title}</span>
                </button>;
            })}
        </div>
    );
}
