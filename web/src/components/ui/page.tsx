import * as React from "react";
import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ICON_STROKE } from "@/lib/design";

// The parts every page is made of (BizControl 2.0, DESIGN-SYSTEM.md): its header (the title, a line under it, the
// actions at the end, a way back), its sections (a title and what belongs to it), a toolbar (search, filters, the view).
// The same on every page, so a page differs only in what it holds. Navigation items for the menu and the phone's bar.

export function PageHeader({ title, subtitle, actions, back, className }: {
    title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode;
    back?: { href: string; label: string }; className?: string;
}) {
    return (
        <header className={cn("flex flex-wrap items-end justify-between gap-x-4 gap-y-3", className)}>
            <div className="min-w-0">
                {back && (
                    <Link href={back.href} className="mb-1 inline-flex items-center gap-1 text-small font-semibold text-brand-text hover:underline">
                        <ChevronRight className="size-4 ltr:rotate-180" aria-hidden />{back.label}
                    </Link>
                )}
                <h1 className="font-display text-title font-extrabold tracking-tight text-ink [text-wrap:balance]">{title}</h1>
                {subtitle && <p className="mt-0.5 text-body text-ink-muted">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
    );
}

export function Section({ title, description, actions, children, className }: {
    title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
    return (
        <section className={cn("grid gap-3", className)}>
            {(title || actions) && (
                <div className="flex flex-wrap items-end justify-between gap-2">
                    <div className="min-w-0">
                        {title && <h2 className="text-heading font-bold text-ink">{title}</h2>}
                        {description && <p className="text-small text-ink-muted">{description}</p>}
                    </div>
                    {actions && <div className="flex items-center gap-2">{actions}</div>}
                </div>
            )}
            {children}
        </section>
    );
}

export function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
    return <div role="toolbar" className={cn("flex flex-wrap items-center gap-2", className)}>{children}</div>;
}

/** An item of the main menu (a computer's side menu) */
export function NavItem({ href, icon: Icon, label, active, badge }: {
    href: string; icon: LucideIcon; label: string; active?: boolean; badge?: React.ReactNode;
}) {
    return (
        <Link href={href} aria-current={active ? "page" : undefined}
            className={cn("flex min-h-10 items-center gap-3 rounded-control px-3 text-body font-semibold transition-colors",
                "focus-visible:outline-2 focus-visible:outline-brand-text",
                active ? "bg-brand-soft text-brand-text" : "text-ink-muted hover:bg-surface-muted hover:text-ink")}>
            <Icon className="size-5 shrink-0" strokeWidth={active ? 2 : ICON_STROKE} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {badge}
        </Link>
    );
}

/** An item of the phone's bottom bar — the icon over a short word (12px, readable) */
export function TabBarItem({ href, icon: Icon, label, active, badge }: {
    href: string; icon: LucideIcon; label: string; active?: boolean; badge?: React.ReactNode;
}) {
    return (
        <Link href={href} aria-current={active ? "page" : undefined}
            className={cn("relative grid min-h-14 flex-1 justify-items-center content-center gap-0.5 px-1 text-caption transition-colors",
                "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-text",
                active ? "font-bold text-brand-text" : "text-ink-muted")}>
            <Icon className="size-5.5" strokeWidth={active ? 2.1 : ICON_STROKE} aria-hidden />
            <span className="max-w-full truncate">{label}</span>
            {badge && <span className="absolute top-1.5 start-1/2 ms-2">{badge}</span>}
        </Link>
    );
}
