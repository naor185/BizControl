"use client";

// The pieces of לוח בקרה (the owner's mockup, 2026-12-18): a widget's frame, a figure card, a change against the
// period before, a part that opens and closes, a client's initials. The look is lib/design's, shared with ניהול עסק.
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, type LucideIcon } from "lucide-react";
import { CARD, ICON_STROKE } from "@/lib/design";
import { intl, tx } from "@/lib/i18n";

export const ils = (cents: number) =>
    (cents / 100).toLocaleString(intl(), { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

/** The change against the period before — a quiet line when there is nothing to compare with, never a made-up percent. */
export function Change({ pct, label }: { pct: number | null | undefined; label: string }) {
    if (pct === null || pct === undefined) {
        return <span className="text-xs text-ink-muted">{tx("אין עדיין נתון להשוואה")}</span>;
    }
    const up = pct > 0, down = pct < 0;
    const Icon = up ? ArrowUp : ArrowDown;
    return (
        <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
            <span dir="ltr" className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-bold tabular-nums ${
                up ? "bg-success-soft text-success" : down ? "bg-danger-soft text-danger" : "bg-surface-muted text-ink-muted"}`}>
                {(up || down) && <Icon className="h-3 w-3" strokeWidth={2.25} aria-hidden />}
                {up ? "+" : ""}{pct}%
            </span>
            {label}
        </span>
    );
}

// each figure's icon in its own soft circle — the card itself is plain white (BizControl 2.0: no gradients)
const TONES = {
    green:  { icon: "bg-success-soft text-success" },
    orange: { icon: "bg-warning-soft text-warning" },
    blue:   { icon: "bg-brand-soft text-brand-text" },
    purple: { icon: "bg-info-soft text-info" },
} as const;

/** One of the four figures at the top: a title, the number, the change, an icon in a soft circle. */
export function KpiCard({ title, value, icon: Icon, tone, change, onOpen, openLabel }: {
    title: string; value: ReactNode; icon: LucideIcon; tone: keyof typeof TONES; change: ReactNode;
    onOpen?: () => void; openLabel?: string;
}) {
    const t = TONES[tone];
    const body = (
        <>
            <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-ink">{title}</div>
                <div className="mt-1 text-[28px] sm:text-[32px] leading-tight font-black tabular-nums text-ink"><span dir="ltr">{value}</span></div>
                <div className="mt-1.5">{change}</div>
            </div>
            <span className={`hidden sm:flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${t.icon}`}>
                <Icon className="h-7 w-7" strokeWidth={ICON_STROKE} aria-hidden />
            </span>
        </>
    );
    const cls = `${CARD} flex items-start gap-3 p-4 sm:p-5 text-start`;
    return onOpen ? (
        <button type="button" onClick={onOpen} aria-label={openLabel ? `${title} — ${openLabel}` : undefined}
            className={`${cls} transition hover:border-line-strong motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40`}>
            {body}
        </button>
    ) : <div className={cls}>{body}</div>;
}

/** A widget's frame: its title with a blue icon, what's beside the title, then its body. */
export function Widget({ title, icon: Icon, side, children, className = "", id }: {
    title: ReactNode; icon: LucideIcon; side?: ReactNode; children: ReactNode; className?: string; id?: string;
}) {
    return (
        <section id={id} className={`${CARD} flex min-w-0 flex-col p-4 sm:p-5 scroll-mt-24 ${className}`}>
            <header className="mb-3.5 flex items-center gap-2.5">
                <Icon className="h-5 w-5 shrink-0 text-brand-text" strokeWidth={ICON_STROKE} aria-hidden />
                <h2 className="min-w-0 flex-1 truncate text-[17px] font-bold text-ink">{title}</h2>
                {side}
            </header>
            {children}
        </section>
    );
}

/** A widget's button at its foot — to the full screen behind it. */
export function WidgetButton({ href, onClick, children, solid = false }: {
    href?: string; onClick?: () => void; children: ReactNode; solid?: boolean;
}) {
    const cls = `mt-auto flex h-10 w-full items-center justify-center gap-2 rounded-control text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40 ${
        solid ? "bg-brand text-on-brand hover:bg-brand-hover" : "bg-brand-soft text-brand-text hover:bg-brand-soft-strong"}`;
    const inner = <>{children}<ArrowRight className="h-4 w-4" strokeWidth={ICON_STROKE} aria-hidden /></>;
    return (
        <div className="mt-auto pt-3">
            {href ? <Link href={href} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>}
        </div>
    );
}

/** A part under the widgets that opens and closes — the full reports and lists, nothing of them left out. Closed it's a
 *  row of ~64px; it opens and closes in ~200ms (the owner, 2026-12-18). Its content comes into the page the first
 *  time it opens (a list loads then, as before) and stays — so closing it again is smooth too. */
export function DashSection({ id, title, hint, icon: Icon, open, onToggle, badge, keepMounted = false, children }: {
    id: string; title: string; hint?: ReactNode; icon: LucideIcon; open: boolean; onToggle: () => void; badge?: ReactNode;
    keepMounted?: boolean;          // its content is in the page from the start (a window it opens keeps its state)
    children: ReactNode;
}) {
    const [opened, setOpened] = useState(open);
    if (open && !opened) setOpened(true);
    return (
        <section id={id} className="overflow-hidden rounded-card border border-line bg-surface shadow-raised scroll-mt-24">
            <h2 className="m-0">
                <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`${id}-body`}
                    className={`flex w-full items-center gap-3 min-h-16 px-4 sm:px-5 py-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-text/40 ${
                        open ? "bg-brand-soft" : "hover:bg-canvas"}`}>
                    <Icon className="h-5 w-5 shrink-0 text-brand-text" strokeWidth={ICON_STROKE} aria-hidden />
                    <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-bold text-ink">{title}</span>
                            {badge}
                        </span>
                        {hint && <span className="mt-0.5 block text-xs text-ink-muted">{hint}</span>}
                    </span>
                    <span className="hidden sm:inline text-xs font-semibold text-ink-muted">{open ? tx("סגור") : tx("פתח")}</span>
                    <ChevronDown className={`h-5 w-5 shrink-0 text-ink transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
                        strokeWidth={ICON_STROKE} aria-hidden />
                </button>
            </h2>
            <div id={`${id}-body`} inert={!open}
                className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                <div className="min-h-0 overflow-hidden">
                    <div className="border-t border-line">{(keepMounted || opened) && children}</div>
                </div>
            </div>
        </section>
    );
}

const AVATAR_TONES = ["bg-brand-soft text-brand-text", "bg-info-soft text-info", "bg-success-soft text-success",
    "bg-warning-soft text-warning", "bg-danger-soft text-danger", "bg-surface-muted text-ink-muted"];

/** A client's initials in a circle — the system keeps no profile pictures of clients. */
export function Initials({ name, size = 36 }: { name: string; size?: number }) {
    const words = name.trim().split(/\s+/).filter(Boolean);
    const letters = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2)).toUpperCase();
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return (
        <span aria-hidden style={{ width: size, height: size }}
            className={`flex shrink-0 items-center justify-center rounded-full text-xs font-bold ${AVATAR_TONES[h % AVATAR_TONES.length]}`}>
            {letters}
        </span>
    );
}

/** A soft block while the numbers load — the same size as what comes, so nothing jumps. */
export function Skeleton({ className = "" }: { className?: string }) {
    return <div className={`animate-pulse rounded-card bg-line/60 motion-reduce:animate-none ${className}`} />;
}
