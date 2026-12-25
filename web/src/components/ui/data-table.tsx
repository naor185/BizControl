import * as React from "react";
import { cn } from "@/lib/utils";

// A table (BizControl 2.0, DESIGN-SYSTEM.md) — for comparing many records on a wide screen. Where it's narrow (a phone,
// a narrow panel — a container query, not the window) the same rows become list rows: never a squeezed table, never a
// sideways-scrolling page. Each column says how it shows there: "title" (the row's name), "subtitle" (joined under
// it), "end" (on the row's end — an amount, a state), "hidden" (only on a wide screen).

export type Column<T> = {
    key: string;
    header: React.ReactNode;
    cell: (row: T) => React.ReactNode;
    align?: "start" | "end";
    numeric?: boolean;
    narrow?: "title" | "subtitle" | "end" | "hidden";
};

export function DataTable<T>({ columns, rows, rowKey, caption, empty, className }: {
    columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; caption: string;
    empty?: React.ReactNode; className?: string;
}) {
    if (!rows.length && empty) return <>{empty}</>;
    const title = columns.find(c => c.narrow === "title") ?? columns[0];
    const subs = columns.filter(c => c.narrow === "subtitle");
    const ends = columns.filter(c => c.narrow === "end");
    return (
        <div className={cn("@container", className)}>
            <div className="hidden overflow-x-auto @xl:block">
                <table className="w-full border-collapse text-body">
                    <caption className="sr-only">{caption}</caption>
                    <thead>
                        <tr className="border-b border-line bg-surface-muted">
                            {columns.map(c => (
                                <th key={c.key} scope="col" className={cn("whitespace-nowrap px-4 py-2.5 text-small font-semibold text-ink-muted",
                                    c.align === "end" || c.numeric ? "text-end" : "text-start")}>{c.header}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                        {rows.map(r => (
                            <tr key={rowKey(r)} className="transition-colors hover:bg-surface-muted/60">
                                {columns.map(c => (
                                    <td key={c.key} className={cn("whitespace-nowrap px-4 py-3 text-ink",
                                        c.align === "end" || c.numeric ? "text-end" : "text-start", c.numeric && "font-bold tabular-nums")}>{c.cell(r)}</td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <ul aria-label={caption} className="divide-y divide-line @xl:hidden">
                {rows.map(r => (
                    <li key={rowKey(r)} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                            <div className="truncate text-body font-semibold text-ink">{title.cell(r)}</div>
                            {subs.length > 0 && (
                                <div className="truncate text-small text-ink-muted">
                                    {subs.map((c, i) => <React.Fragment key={c.key}>{i > 0 && " · "}{c.cell(r)}</React.Fragment>)}
                                </div>
                            )}
                        </div>
                        {ends.length > 0 && (
                            <div className="grid shrink-0 justify-items-end gap-1 text-end">
                                {ends.map(c => <div key={c.key} className={cn(c.numeric && "font-bold tabular-nums")}>{c.cell(r)}</div>)}
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
}
