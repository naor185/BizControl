import * as React from "react";
import { cn } from "@/lib/utils";

// Surfaces (BizControl 2.0, DESIGN-SYSTEM.md): a white panel, a fine border, no more than a hint of shadow — a card is
// a group of things, not decoration. "muted" for a quiet inner block; "interactive" for a card that opens something.
// Its header is a title line with an action at the end; nothing else is a card's job.

type Variant = "panel" | "muted" | "interactive";
const VARIANT: Record<Variant, string> = {
    panel: "border border-line bg-surface shadow-raised",
    muted: "bg-surface-muted",
    interactive: "border border-line bg-surface shadow-raised transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text",
};

const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { variant?: Variant }>(
    ({ className, variant = "panel", ...props }, ref) => (
        <div ref={ref} className={cn("rounded-card text-ink", VARIANT[variant], className)} {...props} />
    )
);
Card.displayName = "Card";

function CardHeader({ title, description, action, className }: {
    title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string;
}) {
    return (
        <div className={cn("flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5", className)}>
            <div className="min-w-0">
                <h3 className="text-body font-bold text-ink">{title}</h3>
                {description && <p className="mt-0.5 text-small text-ink-muted">{description}</p>}
            </div>
            {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
    );
}

const CardContent = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
    <div className={cn("p-4 sm:p-5", className)} {...props} />
);
const CardFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
    <div className={cn("flex flex-wrap items-center gap-2 border-t border-line bg-surface-muted px-4 py-3 sm:px-5", className)} {...props} />
);

export { Card, CardHeader, CardContent, CardFooter };
