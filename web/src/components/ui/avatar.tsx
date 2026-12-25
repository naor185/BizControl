import * as React from "react";
import { cn } from "@/lib/utils";

// A person (BizControl 2.0, DESIGN-SYSTEM.md): their picture, or their initials on a quiet circle. `color` — a worker's
// own calendar colour (a meaning the system keeps), as a thin ring; never a colour per person invented here.
export function initialsOf(name: string): string {
    const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function Avatar({ name, src, size = "md", color, className }: {
    name: string; src?: string | null; size?: "sm" | "md" | "lg"; color?: string | null; className?: string;
}) {
    const dim = { sm: "size-8 text-caption", md: "size-10 text-small", lg: "size-14 text-heading" }[size];
    return (
        <span className={cn("inline-grid shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-surface-muted font-bold text-ink", dim, className)}
            style={color ? { boxShadow: `0 0 0 2px var(--surface), 0 0 0 3.5px ${color}` } : undefined}
            role="img" aria-label={name}>
            {src
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={src} alt="" className="size-full object-cover" />
                : <span aria-hidden>{initialsOf(name)}</span>}
        </span>
    );
}
