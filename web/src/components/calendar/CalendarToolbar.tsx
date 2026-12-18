"use client";

// The calendar's toolbar (the owner's mockup, 2026-12-18) — in place of FullCalendar's own: the views (יום / שבוע /
// חודש) and "היום" on the start side, the dates on screen between the arrows in the middle, the page's own actions on
// the end side (children — the worker filter, a new client, the calendar's settings, "+ הוספת תור"). It only calls
// FullCalendar's own navigation (prev / next / today / changeView) — nothing of how the calendar moves changed.
// On a phone: one compact row — the arrows and the dates, "היום", the views; the actions stay in the page's header.
import type { ReactNode } from "react";
import { Calendar, CalendarDays, ChevronLeft, ChevronRight, Grid3x3 } from "lucide-react";
import { ICON_STROKE } from "@/lib/design";
import { tx, intl } from "@/lib/i18n";

export type CalendarView = "timeGridDay" | "timeGridWeek" | "dayGridMonth";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40";

export default function CalendarToolbar({ range, view, onPrev, onNext, onToday, onView, compact = false, children }: {
    range: string; view: string; onPrev: () => void; onNext: () => void; onToday: () => void;
    onView: (v: CalendarView) => void; compact?: boolean; children?: ReactNode;
}) {
    const en = intl() === "en-GB";
    // "יום" has no English word of its own in lib/en.ts ("יום ראשון" → "Sunday"), so the view's name is written here
    const VIEWS: { id: CalendarView; label: string; icon: typeof Calendar }[] = [
        { id: "timeGridDay", label: en ? "Day" : "יום", icon: CalendarDays },
        { id: "timeGridWeek", label: tx("שבוע"), icon: Grid3x3 },
        { id: "dayGridMonth", label: tx("חודש"), icon: Calendar },
    ];
    const h = compact ? "h-9" : "h-10";
    const views = (
        <div role="group" aria-label={tx("תצוגה")} className={`flex ${h} shrink-0 items-center rounded-xl border border-slate-200 bg-white p-0.5 shadow-sm`}>
            {VIEWS.map(v => {
                const on = view === v.id;
                return (
                    <button key={v.id} type="button" aria-pressed={on} onClick={() => onView(v.id)}
                        className={`flex h-full items-center gap-1.5 rounded-[10px] font-semibold transition ${compact ? "px-2.5 text-[13px]" : "px-3.5 text-sm"} ${on ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"} ${FOCUS}`}>
                        {!compact && <v.icon className="h-4 w-4" strokeWidth={ICON_STROKE} aria-hidden />}{v.label}
                    </button>
                );
            })}
        </div>
    );
    const today = (
        <button type="button" onClick={onToday}
            className={`${h} shrink-0 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-slate-900 ${compact ? "px-3 text-[13px]" : "px-4 text-sm"} ${FOCUS}`}>
            {tx("היום")}
        </button>
    );
    // the earlier dates are on the start side (right in Hebrew) — the arrow points there
    const arrow = (dir: "prev" | "next") => (
        <button type="button" onClick={dir === "prev" ? onPrev : onNext} aria-label={dir === "prev" ? tx("הקודם") : tx("הבא")}
            className={`flex ${compact ? "h-9 w-8" : "h-10 w-10"} shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-slate-900 ${FOCUS}`}>
            {dir === "prev"
                ? <ChevronRight className="h-4 w-4 ltr:rotate-180" strokeWidth={ICON_STROKE} aria-hidden />
                : <ChevronLeft className="h-4 w-4 ltr:rotate-180" strokeWidth={ICON_STROKE} aria-hidden />}
        </button>
    );
    const dates = (
        <h2 aria-live="polite" className={`truncate text-center font-bold tabular-nums text-slate-900 ${compact ? "min-w-0 flex-1 text-[13px]" : "min-w-[12rem] px-1 text-lg"}`}>{range}</h2>
    );

    if (compact) {
        return (
            <div className="flex items-center gap-1.5">
                <div className="flex min-w-0 flex-1 items-center gap-1">{arrow("prev")}{dates}{arrow("next")}</div>
                {today}
                {views}
            </div>
        );
    }
    return (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="flex min-w-0 items-center gap-2">{views}{today}</div>
            <div className="flex items-center gap-2">{arrow("prev")}{dates}{arrow("next")}</div>
            <div className="flex min-w-0 items-center justify-end gap-2">{children}</div>
        </div>
    );
}
