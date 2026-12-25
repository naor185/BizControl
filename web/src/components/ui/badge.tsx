import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { CircleAlert, CircleCheck, CircleX, Clock3, Info, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Labels and states (BizControl 2.0, DESIGN-SYSTEM.md). A colour says what a state MEANS, and is the same on every
// screen: success (paid, done), warning (waits for something — a deposit, an approval), danger (failed, canceled,
// refunded), info (neutral facts), brand (the business's own marks — a club member), neutral. A state is never colour
// alone: StatusBadge always carries a word, and an icon by its meaning.
const badgeVariants = cva(
    "inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full font-semibold [&_svg]:shrink-0",
    {
        variants: {
            tone: {
                neutral: "bg-surface-muted text-ink-muted",
                brand: "bg-brand-soft text-brand-text",
                success: "bg-success-soft text-success",
                warning: "bg-warning-soft text-warning",
                danger: "bg-danger-soft text-danger",
                info: "bg-info-soft text-info",
                outline: "border border-line bg-surface text-ink-muted",
            },
            size: {
                sm: "px-2 py-0.5 text-caption [&_svg]:size-3",
                md: "px-2.5 py-1 text-small [&_svg]:size-3.5",
            },
        },
        defaultVariants: { tone: "neutral", size: "md" },
    }
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
    icon?: LucideIcon;
}

function Badge({ className, tone, size, icon: Icon, children, ...props }: BadgeProps) {
    return (
        <span className={cn(badgeVariants({ tone, size }), className)} {...props}>
            {Icon && <Icon aria-hidden strokeWidth={2} />}
            <span className="truncate">{children}</span>
        </span>
    );
}

const STATUS_ICON: Record<string, LucideIcon> = { success: CircleCheck, warning: Clock3, danger: CircleX, info: Info, brand: CircleCheck, neutral: CircleAlert };

/** A state — its word, and the icon of what it means */
function StatusBadge({ tone = "neutral", children, ...props }: Omit<BadgeProps, "icon">) {
    return <Badge tone={tone} icon={STATUS_ICON[tone ?? "neutral"]} {...props}>{children}</Badge>;
}

/** A small dot for a tight place (a calendar block) — with its meaning for a screen reader and a hover */
function StatusDot({ tone, label, className }: { tone: "success" | "warning" | "danger" | "info" | "brand"; label: string; className?: string }) {
    const bg = { success: "bg-success", warning: "bg-warning", danger: "bg-danger", info: "bg-info", brand: "bg-brand" }[tone];
    return <span role="img" aria-label={label} title={label} className={cn("inline-block size-2 shrink-0 rounded-full", bg, className)} />;
}

export { Badge, StatusBadge, StatusDot, badgeVariants };
