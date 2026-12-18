"use client";

import type { LucideIcon } from "lucide-react";
import { ChevronDown } from "lucide-react";
import { ICON_STROKE } from "@/lib/design";
import { cn } from "@/lib/utils";

// The appointment window's look (the owner's mockup, 2026-12-18) — its labels and boxes in one place, so every field in
// the window (and the service picker) is drawn the same way.

/** A white box — a text box, a list, the date and time boxes */
export const FIELD = "h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] font-semibold text-slate-900 "
    + "shadow-[0_1px_2px_rgba(15,23,42,0.05)] outline-none transition placeholder:font-normal placeholder:text-slate-400 "
    + "hover:border-slate-300 focus:border-blue-500";   // the focus outline itself is the system's (globals.css)

/** A field's name with its icon — "* " after a field that must be filled */
export function FieldLabel({ icon: Icon, children, required, htmlFor, className }: {
    icon: LucideIcon; children: React.ReactNode; required?: boolean; htmlFor?: string; className?: string;
}) {
    return (
        <label htmlFor={htmlFor} className={cn("mb-1.5 flex items-center gap-2 text-sm font-bold text-slate-800", className)}>
            <Icon className="size-[1.15rem] shrink-0 text-blue-600" strokeWidth={ICON_STROKE} aria-hidden />
            <span>{children}</span>
            {required && <span className="text-rose-500" aria-hidden>*</span>}
        </label>
    );
}

/** What a date / time box shows — the value, and the arrow that says it opens */
export function PickerValue({ children, center }: { children: React.ReactNode; center?: boolean }) {
    return (
        <span className="flex w-full items-center gap-2">
            <span className={cn("min-w-0 flex-1 truncate", center ? "text-center" : "text-start")}>{children}</span>
            <ChevronDown className="size-4 shrink-0 text-slate-500" strokeWidth={ICON_STROKE} aria-hidden />
        </span>
    );
}
