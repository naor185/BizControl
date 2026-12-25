import * as React from "react";
import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { tx } from "@/lib/i18n";
import { ICON_STROKE } from "@/lib/design";

// What a screen says about itself (BizControl 2.0, DESIGN-SYSTEM.md): an Alert in a page (something to know or do), and
// the three states every list and screen has — nothing yet (EmptyState), it failed (ErrorState: what happened and how to
// go on), it's on its way (Loading, Skeleton). A short message passing by is a toast (lib/toast).

const ALERT: Record<"info" | "success" | "warning" | "danger", { box: string; icon: LucideIcon }> = {
    info: { box: "border-info/20 bg-info-soft text-info", icon: Info },
    success: { box: "border-success/20 bg-success-soft text-success", icon: CircleCheck },
    warning: { box: "border-warning/25 bg-warning-soft text-warning", icon: TriangleAlert },
    danger: { box: "border-danger/20 bg-danger-soft text-danger", icon: CircleAlert },
};

export function Alert({ tone = "info", title, children, action, className }: {
    tone?: keyof typeof ALERT; title?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; className?: string;
}) {
    const t = ALERT[tone];
    return (
        <div role={tone === "danger" || tone === "warning" ? "alert" : "status"}
            className={cn("flex items-start gap-3 rounded-card border px-4 py-3", t.box, className)}>
            <t.icon className="mt-0.5 size-5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden />
            <div className="min-w-0 flex-1 text-small">
                {title && <div className="text-body font-bold">{title}</div>}
                {children && <div className="text-ink">{children}</div>}
            </div>
            {action && <div className="shrink-0">{action}</div>}
        </div>
    );
}

export function EmptyState({ icon: Icon, title, children, action, className }: {
    icon?: LucideIcon; title: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; className?: string;
}) {
    return (
        <div className={cn("grid justify-items-center gap-2 px-6 py-10 text-center", className)}>
            {Icon && <span className="grid size-12 place-items-center rounded-full bg-surface-muted text-ink-subtle"><Icon className="size-6" strokeWidth={ICON_STROKE} aria-hidden /></span>}
            <div className="text-body font-bold text-ink">{title}</div>
            {children && <p className="max-w-sm text-small text-ink-muted">{children}</p>}
            {action && <div className="mt-2">{action}</div>}
        </div>
    );
}

export function ErrorState({ title, children, action, className }: {
    title?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; className?: string;
}) {
    return (
        <div role="alert" className={cn("grid justify-items-center gap-2 px-6 py-10 text-center", className)}>
            <span className="grid size-12 place-items-center rounded-full bg-danger-soft text-danger"><CircleAlert className="size-6" strokeWidth={ICON_STROKE} aria-hidden /></span>
            <div className="text-body font-bold text-ink">{title ?? tx("לא הצלחנו לטעון")}</div>
            {children && <p className="max-w-sm text-small text-ink-muted">{children}</p>}
            {action && <div className="mt-2">{action}</div>}
        </div>
    );
}

export function Loading({ label, className }: { label?: string; className?: string }) {
    return (
        <div role="status" className={cn("flex items-center justify-center gap-2 py-10 text-small text-ink-muted", className)}>
            <LoaderCircle className="size-5 animate-spin text-brand-text" aria-hidden />{label ?? tx("טוען…")}
        </div>
    );
}

/** A placeholder in the shape of what's coming — a list's rows, a card */
export function Skeleton({ className }: { className?: string }) {
    return <div aria-hidden className={cn("animate-pulse rounded-control bg-surface-muted", className)} />;
}
