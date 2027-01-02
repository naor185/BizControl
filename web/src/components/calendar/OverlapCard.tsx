"use client";

import ClientAvatar from "@/components/ClientAvatar";
import type { EventInput } from "@fullcalendar/core";
import { toLocalDateStr } from "@/lib/format";
import { tx } from "@/lib/i18n";
import { statusMeta } from "@/lib/appointment-status";
import { EventShell } from "./look";

type TimedEvent = EventInput & { id: string; start: string; end: string; extendedProps: Record<string, any> };
/** Google-style mobile week: same starts split the width; later starts layer in front
 * with a small horizontal offset. Keep FullCalendar's actual top, bottom, and ID.
 * Events starting within 15 minutes share a lane group so their headers stay readable.
 * No grouping, selection dialog, or modification of the appointment dates. */
export function mobileOverlapLayout<T extends TimedEvent>(appointments: T[]): { events: EventInput[]; css: string } {
    const days = new Map<string,T[]>();
    const placement = new Map<string,{className:string; narrow:boolean}>();
    const rules: string[] = [];
    for (const e of appointments) {
        const start = new Date(e.start), end = new Date(e.end);
        if (e.extendedProps.isExternalGoogle || !Number.isFinite(+start) || !Number.isFinite(+end) || end <= start || toLocalDateStr(start) !== toLocalDateStr(end)) continue;
        const key = toLocalDateStr(start);
        const day = days.get(key) ?? [];
        day.push(e); days.set(key,day);
    }
    for (const day of days.values()) {
        const sorted = [...day].sort((a,b)=>+new Date(a.start)-+new Date(b.start) || a.id.localeCompare(b.id));
        let cluster:T[] = [], clusterEnd = 0;
        const flush = () => {
            if (cluster.length < 2) { cluster=[]; clusterEnd=0; return; }
            const groups:T[][]=[];
            for (const e of cluster) {
                const last = groups.at(-1);
                if (last && +new Date(e.start)-+new Date(last[0].start)<15*60000 && last.some(a=>+new Date(a.end)>+new Date(e.start))) last.push(e);
                else groups.push([e]);
            }
            groups.forEach((g,level)=>{
                // Scale the shift within a narrow day; earlier cards retain a visible edge.
                const shift = Math.min(22,level*12);
                const width = (100-shift)/g.length;
                g.forEach((e,lane)=>{
                    const cls = "bc-mobile-layer-"+rules.length;
                    const from = shift+lane*width, to = 100-(from+width);
                    rules.push(".bc-cal .fc-timeGridWeek-view .fc-timegrid-event-harness:has(> ."+cls+"){inset-inline-start:"+from+"% !important;inset-inline-end:"+to+"% !important;z-index:"+Math.min(19,level+2)+" !important;}");
                    placement.set(e.id,{className:cls,narrow:g.length>1});
                });
            });
            cluster=[]; clusterEnd=0;
        };
        for (const e of sorted) {
            const start = +new Date(e.start);
            if (cluster.length && start>=clusterEnd) flush();
            cluster.push(e); clusterEnd = Math.max(clusterEnd,+new Date(e.end));
        }
        flush();
    }
    return {events: appointments.map(e=>{
        const v=placement.get(e.id);
        if (!v) return e;
        return {...e,classNames:[...(Array.isArray(e.classNames)?e.classNames:[]),v.className],extendedProps:{...e.extendedProps,mobileLayered:true,mobileLayerNarrow:v.narrow}};
    }),css:rules.join("\n")};
}

export function MobileLayeredCard({eventId,timeText,p}:{eventId:string;timeText:string;p:Record<string,any>}) {
    const name = String(p.client_name || tx("ללא לקוח"));
    const firstName = name.trim().split(/\s+/)[0];
    const waiting = !!p.deposit_amount_cents && !p.payment_verified_at && p.status==="scheduled";
    const paid = !!p.paid_cents && p.remaining_cents != null && p.remaining_cents<=0;
    const partial = !!p.paid_cents && !paid;
    const mark = waiting ? "#d97706" : paid ? "#16a34a" : partial ? "#d97706" : null;
    const service = String(p.title || "");
    const label=[timeText,name,service,p.artist_name,p.status&&p.status!=="scheduled"?statusMeta(p.status).label:""].filter(Boolean).join(" · ");
    return <EventShell accent={p.accent || "#3b82f6"} title={label}>
        <div data-layered-appointment={eventId} className="relative h-full min-w-0 overflow-hidden px-px pt-0.5 text-start leading-tight">
            {mark && <span className="absolute end-px top-px size-1.5 rounded-full ring-1 ring-white" style={{backgroundColor:mark}} aria-hidden />}
            <div className="flex items-center gap-0.5 font-bold text-ink [overflow-wrap:anywhere]" style={{fontSize:p.mobileLayerNarrow?10:11}}>
                {p.client_avatar_version && !p.isWalkIn && !p.mobileLayerNarrow && <ClientAvatar clientId={p.client_id} version={p.client_avatar_version} name={name}
                    className="size-3.5 flex text-[8px] [@container(max-height:1.5rem)]:hidden" />}
                <span className="min-w-0">{firstName}</span>
            </div>
            <div className="text-[10px] text-ink-muted [overflow-wrap:anywhere]">{service}</div>
        </div>
    </EventShell>;
}
