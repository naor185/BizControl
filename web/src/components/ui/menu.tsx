"use client";
import * as React from "react";
import * as M from "@radix-ui/react-dropdown-menu";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// A menu of actions (BizControl 2.0, DESIGN-SYSTEM.md) — "⋮" on a row, "more" in a toolbar. Radix: arrows move, Enter
// picks, Escape closes, focus returns. A destructive item is red and last, after a separator.
export const Menu = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({ children, align = "end" }: { children: React.ReactNode; align?: "start" | "end" }) {
    return (
        <M.Portal>
            <M.Content align={align} sideOffset={6}
                className="z-[80] min-w-48 rounded-card border border-line bg-surface p-1 text-ink shadow-overlay">
                {children}
            </M.Content>
        </M.Portal>
    );
}

export function MenuItem({ icon: Icon, children, onSelect, danger, disabled }: {
    icon?: LucideIcon; children: React.ReactNode; onSelect?: () => void; danger?: boolean; disabled?: boolean;
}) {
    return (
        <M.Item onSelect={onSelect} disabled={disabled}
            className={cn("flex min-h-10 cursor-pointer select-none items-center gap-2.5 rounded-control px-3 text-body outline-none",
                "data-[highlighted]:bg-surface-muted data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
                danger ? "text-danger data-[highlighted]:bg-danger-soft" : "text-ink")}>
            {Icon && <Icon className="size-4.5 shrink-0 opacity-80" aria-hidden />}
            {children}
        </M.Item>
    );
}

export const MenuSeparator = () => <M.Separator className="my-1 h-px bg-line" />;
