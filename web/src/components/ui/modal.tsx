"use client";
import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { tx } from "@/lib/i18n";

// Windows (BizControl 2.0, DESIGN-SYSTEM.md) — one component, two shapes by the screen: on a computer a window in the
// middle; on a phone a sheet from the bottom, to the safe area. `side="end"` is a drawer from the side (details next to a
// list). Built on Radix: a real dialog for a screen reader, focus kept inside and given back on close, Escape closes.
// The main action sits in the footer, always in reach.
export const Modal = D.Root;
export const ModalTrigger = D.Trigger;
export const ModalClose = D.Close;

export function ModalContent({ title, description, side = "center", size = "md", children, footer, className }: {
    title: React.ReactNode; description?: React.ReactNode; side?: "center" | "end"; size?: "sm" | "md" | "lg";
    children: React.ReactNode; footer?: React.ReactNode; className?: string;
}) {
    const width = { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-3xl" }[size];
    const shape = side === "end"
        ? "inset-y-0 end-0 h-full w-full max-w-md rounded-none sm:rounded-s-dialog"
        : cn("inset-x-0 bottom-0 max-h-[92dvh] rounded-t-dialog sm:inset-x-auto sm:bottom-auto sm:start-1/2 sm:top-1/2 sm:w-full sm:-translate-y-1/2 sm:rounded-dialog sm:max-h-[88dvh] ltr:sm:-translate-x-1/2 rtl:sm:translate-x-1/2", width);
    return (
        <D.Portal>
            <D.Overlay className="fixed inset-0 z-[70] bg-ink/35" />
            <D.Content className={cn("fixed z-[71] flex flex-col bg-surface text-ink shadow-overlay focus:outline-none", shape, className)}>
                <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
                    <div className="min-w-0">
                        <D.Title className="text-heading font-bold text-ink">{title}</D.Title>
                        {description
                            ? <D.Description className="mt-0.5 text-small text-ink-muted">{description}</D.Description>
                            : <D.Description className="sr-only">{typeof title === "string" ? title : ""}</D.Description>}
                    </div>
                    <D.Close className="-me-2 grid size-10 shrink-0 place-items-center rounded-control text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand-text" aria-label={tx("סגירה")}>
                        <X className="size-5" aria-hidden />
                    </D.Close>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
                {footer && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-muted px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                        {footer}
                    </div>
                )}
            </D.Content>
        </D.Portal>
    );
}
