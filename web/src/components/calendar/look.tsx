"use client";

// The calendar's look (the owner's mockup, 2026-12-18) — one place for the shell every block on the grid wears and for
// the day's header. A block keeps its own colour — the worker's (or the status's when the worker has none), a task's,
// a class's: what a colour means is the system's and stays as it was — only shown softer: a light tint of it, a thin
// stripe of it on the block's start side, a fine border, dark text. Where a block sits and how tall it is stays
// FullCalendar's (its start and end time) — the shell only fills the box it is given.
import type { ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import { ICON_STROKE } from "@/lib/design";
import { tx, intl } from "@/lib/i18n";

/** A colour mixed with white — `amount` of the colour, 0..1 (#rgb / #rrggbb; anything else gives a light grey). */
export function tint(color: string, amount: number): string {
    let hex = (color || "").trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(hex)) hex = hex.split("").map(c => c + c).join("");
    if (!/^[0-9a-f]{6}$/i.test(hex)) return "#f1f5f9";
    const mix = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * amount + 255 * (1 - amount));
    return `#${[0, 2, 4].map(i => mix(i).toString(16).padStart(2, "0")).join("")}`;
}

/** Opaque worker/service hue, darkened only enough to keep white text at WCAG 5.5:1. */
export function solidAccent(color: string): string {
    let hex = (color || "").trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(hex)) hex = hex.split("").map(c => c + c).join("");
    if (!/^[0-9a-f]{6}$/i.test(hex)) hex = "526274";
    let rgb = [0,2,4].map(i => parseInt(hex.slice(i,i+2),16));
    const lum = (a:number[]) => a.map(n=>{const v=n/255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);
    while (1.05/(lum(rgb)+0.05) < 5.5) rgb=rgb.map(n=>Math.floor(n*0.94));
    return "#"+rgb.map(n=>n.toString(16).padStart(2,"0")).join("");
}

/**
 * The block's shell. `fit`: "fill" — the block's whole height (an appointment, a class); "grow" — at least its height,
 * longer when its text needs it (a task on a phone); "auto" — as tall as its text (the all-day row, the month).
 * `strip` — the coloured stripe (a chip in the all-day row has none).
 */
export function EventShell({ accent, fit = "fill", strip = true, solid = false, status, title, className = "", children }: {
    accent: string; fit?: "fill" | "grow" | "auto"; strip?: boolean; solid?: boolean; status?: string; title?: string; className?: string; children: ReactNode;
}) {
    const stripe = strip && !solid;
    const height = fit === "fill" ? "h-full" : fit === "grow" ? "min-h-full" : "";
    // a block of a fixed height is a container of its size, so what's inside can ask how tall it is (a row that has no
    // room goes whole, rather than cut through its letters); the others only by their width
    const container = fit === "fill" ? "@container [container-type:size]" : "@container";
    return (
        <div title={title}
            className={`${container} relative w-full overflow-hidden rounded-[7px] border ${solid ? "text-white" : "text-ink"} ${height} ${className}`}
            style={{ backgroundColor: solid ? solidAccent(accent) : tint(accent, 0.14), borderColor: solid ? "rgba(255,255,255,0.55)" : tint(accent, 0.42), borderStyle: solid && (status === "canceled" || status === "no_show") ? "dashed" : "solid", boxShadow: "0 0 0 1px #fff, 0 1px 2px rgba(15,23,42,0.06)" }}>
            {stripe && <span aria-hidden className="absolute inset-y-0 start-0 w-[3px]" style={{ backgroundColor: accent }} />}
            <div className={`${height} ${stripe ? "ps-[3px]" : ""}`}>{children}</div>
        </div>
    );
}

/** How many appointments a day has — "אין תורים", "תור אחד", "3 תורים". */
export function countText(n: number): string {
    return n === 0 ? tx("אין תורים") : n === 1 ? tx("תור אחד") : tx("{0} תורים", { 0: n });
}

/** A day's header in the day and week views: the weekday, the date, how many appointments, "היום" on today. On a
 *  narrow column (a week on a phone) only the weekday, the date and "היום". */
export function DayHeader({ date, isToday, count }: { date: Date; isToday: boolean; count: number }) {
    const weekday = date.toLocaleDateString(intl(), { weekday: "short" });
    const dm = date.toLocaleDateString(intl(), { day: "numeric", month: "numeric" });
    return (
        <div className="@container flex w-full flex-col items-center gap-0.5 py-1.5">
            <span className="text-[13px] font-bold leading-tight text-ink @max-[4.5rem]:text-[11px]">{weekday}</span>
            <span className="text-lg font-extrabold leading-tight tabular-nums text-ink @max-[4.5rem]:text-[13px]">{dm}</span>
            <span className="flex min-h-5 items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                {isToday && <span className="rounded-full bg-brand px-2 py-px text-[11px] font-bold leading-4 text-on-brand @max-[4.5rem]:px-1.5 @max-[4.5rem]:text-[10px]">{tx("היום")}</span>}
                <span className="flex items-center gap-1 @max-[4.5rem]:hidden">
                    {!(isToday && count === 0) && <CalendarDays className="h-3.5 w-3.5 shrink-0 text-ink-subtle" strokeWidth={ICON_STROKE} aria-hidden />}
                    {!(isToday && count === 0) && <span className="whitespace-nowrap">{countText(count)}</span>}
                </span>
                {/* a narrow column (a week on a phone): the count alone, small — today has its tag there instead */}
                {!isToday && <span className="hidden whitespace-nowrap text-[9.5px] leading-4 @max-[4.5rem]:inline">{countText(count)}</span>}
            </span>
        </div>
    );
}
