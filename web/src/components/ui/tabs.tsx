"use client";
import * as React from "react";
import * as T from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

// Tabs (BizControl 2.0, DESIGN-SYSTEM.md) — parts of one screen. "line": a screen's sections (a client's card); "segment":
// a switch between views of the same thing (day / week). Radix: arrows move between them; the selected one is marked
// for a screen reader, not by colour alone (the line, the weight).
export const Tabs = T.Root;
export const TabsContent = ({ className, ...p }: T.TabsContentProps) => (
    <T.Content className={cn("focus-visible:outline-none", className)} {...p} />
);

export function TabsList({ variant = "line", className, children, label }: {
    variant?: "line" | "segment"; className?: string; children: React.ReactNode; label: string;
}) {
    return (
        <T.List aria-label={label} data-variant={variant}
            className={cn("group/tabs flex", variant === "line"
                ? "gap-1 overflow-x-auto border-b border-line"
                : "inline-flex rounded-control bg-surface-muted p-1", className)}>
            {children}
        </T.List>
    );
}

export function TabsTrigger({ value, children, className }: { value: string; children: React.ReactNode; className?: string }) {
    return (
        <T.Trigger value={value}
            className={cn("inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-body font-semibold text-ink-muted transition-colors",
                "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-text",
                // line
                "group-data-[variant=line]/tabs:-mb-px group-data-[variant=line]/tabs:border-b-2 group-data-[variant=line]/tabs:border-transparent",
                "group-data-[variant=line]/tabs:data-[state=active]:border-brand group-data-[variant=line]/tabs:data-[state=active]:text-ink",
                // segment
                "group-data-[variant=segment]/tabs:min-h-9 group-data-[variant=segment]/tabs:rounded-[8px]",
                "group-data-[variant=segment]/tabs:data-[state=active]:bg-surface group-data-[variant=segment]/tabs:data-[state=active]:text-ink group-data-[variant=segment]/tabs:data-[state=active]:shadow-raised",
                "hover:text-ink", className)}>
            {children}
        </T.Trigger>
    );
}
