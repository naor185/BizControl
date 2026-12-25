import * as React from "react";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

// Lists (BizControl 2.0, DESIGN-SYSTEM.md): rows divided by a fine line — the system's default way to show many of a
// thing, on a phone and a computer alike (a table only for wide comparisons — DataTable). A row: something at the
// start (an avatar, an icon, a time), its title and one line under it, and at the end a state or an action. A row that
// opens something is a button and shows a chevron.

export function List({ className, children, label }: { className?: string; children: React.ReactNode; label?: string }) {
    return <ul aria-label={label} className={cn("divide-y divide-line", className)}>{children}</ul>;
}

export function ListRow({ leading, title, subtitle, trailing, onClick, className }: {
    leading?: React.ReactNode; title: React.ReactNode; subtitle?: React.ReactNode; trailing?: React.ReactNode;
    onClick?: () => void; className?: string;
}) {
    const inner = (
        <>
            {leading && <div className="shrink-0">{leading}</div>}
            <div className="min-w-0 flex-1">
                <div className="truncate text-body font-semibold text-ink">{title}</div>
                {subtitle && <div className="truncate text-small text-ink-muted">{subtitle}</div>}
            </div>
            {trailing && <div className="flex shrink-0 items-center gap-2">{trailing}</div>}
            {onClick && <ChevronLeft className="size-4.5 shrink-0 text-ink-subtle rtl:rotate-0 ltr:rotate-180" aria-hidden />}
        </>
    );
    const row = "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-start";
    return (
        <li>
            {onClick
                ? <button type="button" onClick={onClick} className={cn(row, "transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-text", className)}>{inner}</button>
                : <div className={cn(row, className)}>{inner}</div>}
        </li>
    );
}
