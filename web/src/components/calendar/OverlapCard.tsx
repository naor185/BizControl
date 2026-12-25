"use client";

import type { EventInput } from "@fullcalendar/core";
import { toLocalDateStr } from "@/lib/format";
import { intl, tx } from "@/lib/i18n";
import { solidAccent } from "./look";

type AppointmentProps = {
    client_name?: string | null;
    title?: string | null;
    artist_name?: string | null;
    accent?: string;
    status?: string;
    isExternalGoogle?: boolean;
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

export default function OverlapCard({ members }: { members: OverlapMember[] }) {
    const start = Math.min(...members.map(m=>+new Date(m.start)));
    const end = Math.max(...members.map(m=>+new Date(m.end)));
    const range = Math.max(1,end-start);
    const label = tx("{0} תורים במקביל", {0:members.length});
    return (
        <div data-overlap-card aria-label={label} title={members.map(m=>memberName(m)+" "+overlapTime(m.start)+"–"+overlapTime(m.end)).join("\n")}
            className="@container [container-type:size] flex h-full w-full flex-col overflow-hidden rounded-[7px] border border-line-strong bg-surface-muted shadow-sm">
            <div className="shrink-0 bg-ink px-px py-0.5 text-center text-[10.5px] font-bold leading-tight text-white" aria-hidden>
                {members.length} <span className="block text-[9.5px]"> {tx("במקביל")}</span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden p-0.5 [@container(max-height:2.6rem)]:hidden">
                {members.map(m => {
                    const offset = 100*(+new Date(m.start)-start)/range;
                    const length = 100*(+new Date(m.end)- +new Date(m.start))/range;
                    return <div key={m.id} className="shrink-0 rounded-[4px] px-0.5 py-1 text-center text-white leading-tight"
                        style={{backgroundColor:solidAccent(m.extendedProps.accent || "#3b82f6")}}>
                        <div className="text-[10.5px] font-bold [overflow-wrap:anywhere]">{memberName(m).trim().split(/\s+/)[0]}</div>
                        <div className="whitespace-nowrap text-[10px] tabular-nums" dir="ltr">{overlapTime(m.start)}</div>
                        <div aria-hidden className="relative mt-1 h-[3px] rounded bg-white/35" dir="ltr"><span className="absolute h-full rounded bg-white" style={{left:offset+"%",width:length+"%"}}/></div>
                    </div>;
                })}
            </div>
        </div>
    );
}
