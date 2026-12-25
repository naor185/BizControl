import * as React from "react";
import { TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ICON_STROKE } from "@/lib/design";

// A figure that matters (BizControl 2.0, DESIGN-SYSTEM.md) — the one card for it: its name, the number, how it moved
// and what it means. Replaces the three earlier ones (ui/stat-card, StatCard, the dashboard's KpiCard) as screens move
// to the system. No gradient, no coloured box: the number is the point. `href`/`onClick` make it open its detail.
export function Metric({ label, value, delta, deltaLabel, hint, icon: Icon, onClick, className }: {
    label: React.ReactNode; value: React.ReactNode;
    /** the change in percent — up is green, down is red; null/undefined: nothing to compare */
    delta?: number | null; deltaLabel?: string; hint?: React.ReactNode; icon?: LucideIcon;
    onClick?: () => void; className?: string;
}) {
    const up = (delta ?? 0) >= 0;
    const body = (
        <>
            <div className="flex items-center justify-between gap-2">
                <span className="text-small text-ink-muted">{label}</span>
                {Icon && <Icon className="size-4.5 text-ink-subtle" strokeWidth={ICON_STROKE} aria-hidden />}
            </div>
            <div className="mt-1.5 text-title font-extrabold tracking-tight text-ink tabular-nums">{value}</div>
            {delta != null && (
                <div className={cn("mt-1 flex flex-wrap items-center gap-x-1 text-small font-semibold", up ? "text-success" : "text-danger")}>
                    {up ? <TrendingUp className="size-3.5 shrink-0" aria-hidden /> : <TrendingDown className="size-3.5 shrink-0" aria-hidden />}
                    {/* "+12%" stays "+12%" in a Hebrew line */}
                    <bdi dir="ltr" className="tabular-nums">{up ? "+" : "−"}{Math.abs(Math.round(delta))}%</bdi>
                    {deltaLabel && <span className="font-normal text-ink-muted">{deltaLabel}</span>}
                </div>
            )}
            {hint && <div className="mt-1 text-small text-ink-muted">{hint}</div>}
        </>
    );
    const cls = cn("rounded-card border border-line bg-surface p-4 text-start shadow-raised", className);
    return onClick
        ? <button type="button" onClick={onClick} className={cn(cls, "w-full transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text")}>{body}</button>
        : <div className={cls}>{body}</div>;
}
