"use client";

import { ICON_STROKE } from "@/lib/design";
import { cn } from "@/lib/utils";
import { ICON_INFO } from "@/lib/serviceIcons/icons";
import type { IconKey } from "@/lib/serviceIcons/resolve";

// A service's icon as shown — one place for its look (the owner's mockup, 2026-12-18): a thin blue line icon, on a
// light rounded square where it stands by itself.

/** The icon alone, in the text's color */
export function IconGlyph({ iconKey, className }: { iconKey: IconKey; className?: string }) {
    const Icon = ICON_INFO[iconKey]?.icon ?? ICON_INFO.general.icon;
    return <Icon className={cn("size-5", className)} strokeWidth={ICON_STROKE} aria-hidden />;
}

const SIZES = {
    sm: "size-8 rounded-control [&>svg]:size-4",
    md: "size-10 rounded-control [&>svg]:size-5",
    lg: "size-16 rounded-card [&>svg]:size-8",
} as const;

/** The icon on its light square — a service in a list, the service form's preview */
export function IconTile({ iconKey, size = "md", className }: { iconKey: IconKey; size?: keyof typeof SIZES; className?: string }) {
    return (
        <span className={cn("grid shrink-0 place-items-center bg-brand-soft text-brand-text ring-1 ring-inset ring-brand/25", SIZES[size], className)}>
            <IconGlyph iconKey={iconKey} className="size-auto" />
        </span>
    );
}
