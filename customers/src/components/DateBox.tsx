"use client";
// A date box with BizFind's own month — never the browser's or the phone's picker (the owner, 2026-12-01: "the date
// in the system's look, everywhere"). Hebrew, right to left, in the --bf-* colors; a sheet from the bottom.
import { useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const day = (v: string) => new Date(`${v}T12:00:00`);
const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const DAYS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

export default function DateBox({ value, onChange, label, min, max, style }: {
    value: string; onChange: (v: string) => void; label: string; min?: string; max?: string; style?: CSSProperties;
}) {
    const [open, setOpen] = useState(false);
    const chosen = ISO.test(value) ? value : "";
    const today = iso(new Date());
    const [month, setMonth] = useState(() => { const d = day(chosen || (min && today < min ? min : today)); return new Date(d.getFullYear(), d.getMonth(), 1); });
    const ok = (v: string) => (!min || v >= min) && (!max || v <= max);
    const cells: (Date | null)[] = [
        ...Array.from({ length: month.getDay() }, () => null),
        ...Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
    ];
    const go = (n: number) => setMonth(m => new Date(m.getFullYear(), m.getMonth() + n, 1));
    const navBtn: CSSProperties = { width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 12, border: "none", background: "transparent", color: "var(--bf-text)", cursor: "pointer" };

    return (
        <>
            <button type="button" aria-label={label} onClick={() => setOpen(true)}
                style={{ textAlign: "start", cursor: "pointer", fontVariantNumeric: "tabular-nums", ...style }}>
                {chosen ? new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long" }).format(day(chosen))
                    : <span style={{ opacity: 0.55 }}>בחירת תאריך</span>}
            </button>
            {open && (
                <div role="dialog" aria-modal="true" aria-label={label} onClick={e => e.target === e.currentTarget && setOpen(false)}
                    style={{ position: "fixed", inset: 0, zIndex: 300, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                    <div dir="rtl" style={{ width: "100%", maxWidth: 440, background: "var(--bf-surface)", color: "var(--bf-text)", borderRadius: "24px 24px 0 0",
                        padding: "1rem 1rem calc(1rem + env(safe-area-inset-bottom, 0px))", boxShadow: "0 -10px 40px rgb(var(--bf-text-rgb) / .15)" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
                            <span style={{ fontWeight: 800 }}>{label}</span>
                            <button type="button" aria-label="סגירה" onClick={() => setOpen(false)} style={navBtn}><X size={20} aria-hidden /></button>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
                            <button type="button" aria-label="החודש הקודם" onClick={() => go(-1)} style={navBtn}><ChevronRight size={20} aria-hidden /></button>
                            <span style={{ fontWeight: 800, fontSize: "1.05rem" }}>{MONTHS[month.getMonth()]} {month.getFullYear()}</span>
                            <button type="button" aria-label="החודש הבא" onClick={() => go(1)} style={navBtn}><ChevronLeft size={20} aria-hidden /></button>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, textAlign: "center" }}>
                            {DAYS.map(d => <div key={d} style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--bf-muted)", padding: "0.25rem 0" }}>{d}</div>)}
                            {cells.map((d, i) => {
                                if (!d) return <div key={`e${i}`} />;
                                const v = iso(d);
                                const on = v === chosen;
                                const can = ok(v);
                                return (
                                    <button key={v} type="button" disabled={!can} aria-pressed={on} onClick={() => { onChange(v); setOpen(false); }}
                                        style={{ height: 44, borderRadius: 999, fontSize: "1rem", fontWeight: 700, fontVariantNumeric: "tabular-nums", cursor: can ? "pointer" : "default",
                                            border: v === today && !on ? "1px solid var(--bf-accent)" : "1px solid transparent",
                                            background: on ? "var(--bf-accent)" : "transparent",
                                            color: on ? "var(--bf-on-accent)" : can ? "var(--bf-text)" : "rgb(var(--bf-text-rgb) / .25)" }}>
                                        {d.getDate()}
                                    </button>
                                );
                            })}
                        </div>
                        {ok(today) && (
                            <button type="button" onClick={() => { onChange(today); setOpen(false); }}
                                style={{ width: "100%", marginTop: "0.75rem", minHeight: 44, borderRadius: 12, border: "1px solid var(--bf-line)", background: "transparent", color: "var(--bf-text)", fontWeight: 700, cursor: "pointer" }}>
                                היום
                            </button>
                        )}
                    </div>
                </div>
            )}
        </>
    );
}
