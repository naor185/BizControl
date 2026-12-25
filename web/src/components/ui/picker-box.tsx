"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLang } from "@/components/LanguageProvider";
import BottomSheet from "@/components/ui/bottom-sheet";

// A date / time box that looks the same everywhere, its value drawn here, and its picker the system's own — never the
// browser's or the phone's (the owner, 2026-12-01: "the hours and the date in the system's look, in the whole system,
// not one at a time"). Every date, time, date-and-time and month box in the system is one of these.
// - date: a month of our own opens, in the system's language and direction — the phone's own date picker spoke the
//   language the app is registered in with Apple (English), whatever the system was set to (the owner, 2026-10-12).
// - time: hours and minutes of our own (5-minute steps; a saved odd minute is offered too).
// - datetime ("2026-12-01T13:00"): a date box and a time box side by side.
// - month ("2026-12"): the year and its twelve months.
interface PickerBoxProps {
    type: "date" | "time" | "datetime" | "month";
    value: string;
    onChange: (value: string) => void;
    label: string;
    /** What the box shows — the value itself (a date as "12.10.2026") when not given */
    display?: React.ReactNode;
    /** The look of the visible box */
    className?: string;
    style?: React.CSSProperties;
    /** date: the first / last day that can be picked ("2026-10-12") */
    min?: string;
    max?: string;
    disabled?: boolean;
    /** the picker offers "ניקוי" to empty the box (default: a date yes — the phone's own picker had "Reset" too —, a time no) */
    clearable?: boolean;
}

const WORDS = {
    he: { today: "היום", clear: "ניקוי", choose: "בחירת תאריך", prev: "החודש הקודם", next: "החודש הבא", month: "חודש", year: "שנה",
          hour: "שעה", minute: "דקות", done: "אישור", chooseMonth: "בחירת חודש", prevYear: "השנה הקודמת", nextYear: "השנה הבאה" },
    en: { today: "Today", clear: "Clear", choose: "Choose a date", prev: "Previous month", next: "Next month", month: "Month", year: "Year",
          hour: "Hour", minute: "Minutes", done: "Done", chooseMonth: "Choose a month", prevYear: "Previous year", nextYear: "Next year" },
} as const;
const TIME = /^\d{2}:\d{2}/;
const MONTH = /^\d{4}-\d{2}$/;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-10-12" — the date's own day, never shifted by the time zone */
function iso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function day(v: string): Date {
    return new Date(`${v}T12:00:00`);
}

export default function PickerBox({ type, value, onChange, label, display, className, style, min, max, disabled, clearable: clearableAsked }: PickerBoxProps) {
    const clearable = clearableAsked ?? type !== "time";
    const { locale } = useLang();
    const [open, setOpen] = useState(false);
    const box = cn("w-full text-center tabular-nums", className);
    const words = WORDS[locale] ?? WORDS.he;
    const button = cn(box, "block disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-text");

    if (type === "datetime") {
        const [d, t] = (value || "").split("T");
        const join = (nd: string, nt: string) => onChange(nd ? `${nd}T${(nt || "00:00").slice(0, 5)}` : "");
        return (
            <div className="flex gap-2 min-w-0">
                <div className="flex-[3] min-w-0">
                    <PickerBox type="date" value={d || ""} onChange={nd => join(nd, t || "")} label={label} className={className} style={style}
                        min={min?.slice(0, 10)} max={max?.slice(0, 10)} disabled={disabled} clearable={clearable} />
                </div>
                <div className="flex-[2] min-w-0">
                    <PickerBox type="time" value={(t || "").slice(0, 5)} onChange={nt => join(d || new Date().toISOString().slice(0, 10), nt)} label={label}
                        className={className} style={style} disabled={disabled} clearable={false} />
                </div>
            </div>
        );
    }

    if (type === "month") {
        const shown = display ?? (MONTH.test(value)
            ? new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(day(`${value}-01`))
            : <span className="opacity-50">{words.chooseMonth}</span>);
        return (
            <>
                <button type="button" onClick={() => setOpen(true)} aria-label={label} disabled={disabled} style={style} className={button}>{shown}</button>
                {open && <YearSheet value={value} label={label} onPick={m => { onChange(m); setOpen(false); }} onClose={() => setOpen(false)} />}
            </>
        );
    }

    if (type === "time") {
        return (
            <>
                <button type="button" onClick={() => setOpen(true)} aria-label={label} disabled={disabled} style={style} className={button}>
                    {display ?? (TIME.test(value) ? value.slice(0, 5) : "--:--")}
                </button>
                {open && <TimeSheet value={value} label={label} clearable={clearable} onChange={onChange} onClose={() => setOpen(false)} />}
            </>
        );
    }

    {
        const shown = display ?? (ISO.test(value)
            ? new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric" }).format(day(value))
            : <span className="opacity-50">{words.choose}</span>);
        return (
            <>
                <button type="button" onClick={() => setOpen(true)} aria-label={label} disabled={disabled} style={style} className={button}>
                    {shown}
                </button>
                {open && (
                    <MonthSheet value={value} label={label} min={min} max={max} clearable={clearable}
                        onPick={d => { onChange(d); setOpen(false); }} onClose={() => setOpen(false)} />
                )}
            </>
        );
    }
}

/** Hours and minutes of our own — a tap on an hour sets it, a tap on minutes sets them and closes. */
function TimeSheet({ value, label, clearable, onChange, onClose }: {
    value: string; label: string; clearable: boolean; onChange: (v: string) => void; onClose: () => void;
}) {
    const { locale } = useLang();
    const words = WORDS[locale] ?? WORDS.he;
    const [h0, m0] = TIME.test(value) ? value.slice(0, 5).split(":").map(Number) : [NaN, NaN];
    const [hour, setHour] = useState<number | null>(Number.isNaN(h0) ? null : h0);
    const [minute, setMinute] = useState<number | null>(Number.isNaN(m0) ? null : m0);
    const two = (n: number) => String(n).padStart(2, "0");
    const minutes = Array.from(new Set([...Array.from({ length: 12 }, (_, i) => i * 5), ...(minute != null ? [minute] : [])])).sort((a, b) => a - b);
    const put = (h: number, m: number) => onChange(`${two(h)}:${two(m)}`);
    const cell = (on: boolean) => cn("h-11 rounded-control text-base font-bold tabular-nums transition-colors",
        on ? "bg-brand text-on-brand" : "bg-surface-muted text-ink hover:bg-line/70");

    return (
        <BottomSheet open onClose={onClose} title={label} layer="z-[2000]">
            <div className="select-none">
                <div dir="ltr" className="text-center text-4xl font-black tabular-nums text-ink mb-4">
                    {hour != null ? two(hour) : "--"}:{minute != null ? two(minute) : "--"}
                </div>
                <div className="text-xs font-bold text-ink-muted mb-1.5">{words.hour}</div>
                <div dir="ltr" className="grid grid-cols-6 gap-1.5">
                    {Array.from({ length: 24 }, (_, h) => (
                        <button key={h} type="button" aria-pressed={hour === h} className={cell(hour === h)}
                            onClick={() => { setHour(h); put(h, minute ?? 0); if (minute == null) setMinute(0); }}>
                            {two(h)}
                        </button>
                    ))}
                </div>
                <div className="text-xs font-bold text-ink-muted mt-4 mb-1.5">{words.minute}</div>
                <div dir="ltr" className="grid grid-cols-6 gap-1.5">
                    {minutes.map(m => (
                        <button key={m} type="button" aria-pressed={minute === m} className={cell(minute === m)}
                            onClick={() => { setMinute(m); put(hour ?? 9, m); if (hour == null) setHour(9); onClose(); }}>
                            :{two(m)}
                        </button>
                    ))}
                </div>
                <div className="mt-4 flex gap-2">
                    <button type="button" onClick={onClose}
                        className="flex-1 min-h-11 rounded-control bg-ink text-white text-sm font-bold hover:bg-ink/90">
                        {words.done}
                    </button>
                    {clearable && value && (
                        <button type="button" onClick={() => { onChange(""); onClose(); }}
                            className="flex-1 min-h-11 rounded-control border border-line text-sm font-bold text-ink-muted hover:bg-surface-muted">
                            {words.clear}
                        </button>
                    )}
                </div>
            </div>
        </BottomSheet>
    );
}

/** A year and its twelve months ("2026-12"). */
function YearSheet({ value, label, onPick, onClose }: { value: string; label: string; onPick: (m: string) => void; onClose: () => void }) {
    const { locale, dir } = useLang();
    const words = WORDS[locale] ?? WORDS.he;
    const now = new Date();
    const [year, setYear] = useState(MONTH.test(value) ? Number(value.slice(0, 4)) : now.getFullYear());
    const chosen = MONTH.test(value) ? value : "";
    const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
    const Forward = dir === "rtl" ? ChevronLeft : ChevronRight;
    return (
        <BottomSheet open onClose={onClose} title={label} layer="z-[2000]">
            <div dir={dir} className="select-none">
                <div className="flex items-center justify-between mb-3">
                    <button type="button" onClick={() => setYear(y => y - 1)} aria-label={words.prevYear}
                        className="w-11 h-11 flex items-center justify-center rounded-control hover:bg-line/70 text-ink-muted"><Back className="w-5 h-5" aria-hidden /></button>
                    <div className="text-lg font-black tabular-nums text-ink">{year}</div>
                    <button type="button" onClick={() => setYear(y => y + 1)} aria-label={words.nextYear}
                        className="w-11 h-11 flex items-center justify-center rounded-control hover:bg-line/70 text-ink-muted"><Forward className="w-5 h-5" aria-hidden /></button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: 12 }, (_, i) => {
                        const v = `${year}-${String(i + 1).padStart(2, "0")}`;
                        const isNow = year === now.getFullYear() && i === now.getMonth();
                        return (
                            <button key={v} type="button" onClick={() => onPick(v)} aria-pressed={v === chosen}
                                className={cn("min-h-11 rounded-control text-sm font-bold transition-colors",
                                    v === chosen ? "bg-brand text-on-brand" : isNow ? "text-brand-text ring-1 ring-inset ring-brand/25 hover:bg-brand-soft" : "bg-surface-muted text-ink hover:bg-line/70")}>
                                {new Intl.DateTimeFormat(locale, { month: "long" }).format(new Date(year, i, 1))}
                            </button>
                        );
                    })}
                </div>
            </div>
        </BottomSheet>
    );
}

function MonthSheet({ value, label, min, max, clearable, onPick, onClose }: {
    value: string; label: string; min?: string; max?: string; clearable: boolean;
    onPick: (d: string) => void; onClose: () => void;
}) {
    const { locale, dir } = useLang();
    const words = WORDS[locale] ?? WORDS.he;
    const chosen = ISO.test(value) ? value : "";
    const lo = min && ISO.test(min) ? min : "";
    const hi = max && ISO.test(max) ? max : "";
    const today = iso(new Date());
    // opens on the chosen day's month — or today's, kept within min / max
    const [month, setMonth] = useState(() => {
        const d = day(chosen || (hi && today > hi ? hi : lo && today < lo ? lo : today));
        return new Date(d.getFullYear(), d.getMonth(), 1);
    });

    const thisYear = new Date().getFullYear();
    const firstYear = lo ? day(lo).getFullYear() : thisYear - 100;      // far enough back for a birthday
    const lastYear = hi ? day(hi).getFullYear() : thisYear + 10;
    const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => lastYear - i);
    const monthNames = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(locale, { month: "long" }).format(new Date(2026, i, 1)));
    const weekdays = Array.from({ length: 7 }, (_, i) =>
        new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(new Date(2026, 9, 11 + i)));   // 11.10.2026 is a Sunday
    const cells: (Date | null)[] = [
        ...Array.from({ length: month.getDay() }, () => null),
        ...Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() },
            (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
    ];
    const allowed = (v: string) => (!lo || v >= lo) && (!hi || v <= hi);
    const go = (y: number, m: number) => setMonth(new Date(y, m, 1));
    // in a right-to-left language the next month is to the left
    const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
    const Forward = dir === "rtl" ? ChevronLeft : ChevronRight;
    const select = "min-h-11 rounded-control border border-line bg-white px-2 text-base font-bold text-ink";

    return (
        <BottomSheet open onClose={onClose} title={label} layer="z-[2000]">
            <div dir={dir} className="select-none">
                <div className="flex items-center justify-between gap-2 mb-3">
                    <button type="button" onClick={() => go(month.getFullYear(), month.getMonth() - 1)} aria-label={words.prev}
                        className="w-11 h-11 shrink-0 flex items-center justify-center rounded-control hover:bg-line/70 text-ink-muted">
                        <Back className="w-5 h-5" aria-hidden />
                    </button>
                    <div className="flex items-center gap-2 min-w-0">
                        <select value={month.getMonth()} onChange={e => go(month.getFullYear(), Number(e.target.value))} aria-label={words.month} className={select}>
                            {monthNames.map((n, i) => <option key={i} value={i}>{n}</option>)}
                        </select>
                        <select value={month.getFullYear()} onChange={e => go(Number(e.target.value), month.getMonth())} aria-label={words.year} className={cn(select, "tabular-nums")}>
                            {(years.includes(month.getFullYear()) ? years : [month.getFullYear(), ...years]).map(y => <option key={y} value={y}>{y}</option>)}
                        </select>
                    </div>
                    <button type="button" onClick={() => go(month.getFullYear(), month.getMonth() + 1)} aria-label={words.next}
                        className="w-11 h-11 shrink-0 flex items-center justify-center rounded-control hover:bg-line/70 text-ink-muted">
                        <Forward className="w-5 h-5" aria-hidden />
                    </button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center">
                    {weekdays.map((w, i) => <div key={i} className="text-xs font-semibold text-ink-subtle py-1">{w}</div>)}
                    {cells.map((d, i) => {
                        if (!d) return <div key={`e${i}`} />;
                        const v = iso(d);
                        const ok = allowed(v);
                        return (
                            <button key={v} type="button" onClick={() => onPick(v)} disabled={!ok}
                                aria-label={new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d)}
                                aria-pressed={v === chosen}
                                className={cn("h-11 rounded-full text-base font-semibold tabular-nums transition-colors disabled:text-ink-subtle disabled:hover:bg-transparent",
                                    v === chosen ? "bg-brand text-on-brand"
                                        : v === today ? "text-brand-text ring-1 ring-inset ring-brand/25 hover:bg-brand-soft"
                                            : "text-ink hover:bg-line/70")}>
                                {d.getDate()}
                            </button>
                        );
                    })}
                </div>
                <div className="mt-4 flex gap-2">
                    {allowed(today) && (
                        <button type="button" onClick={() => onPick(today)}
                            className="flex-1 min-h-11 rounded-control border border-line text-sm font-bold text-ink hover:bg-surface-muted">
                            {words.today}
                        </button>
                    )}
                    {clearable && chosen && (
                        <button type="button" onClick={() => onPick("")}
                            className="flex-1 min-h-11 rounded-control border border-line text-sm font-bold text-ink-muted hover:bg-surface-muted">
                            {words.clear}
                        </button>
                    )}
                </div>
            </div>
        </BottomSheet>
    );
}
