"use client";

import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useBackButtonClose } from "@/lib/backButtonStack";

import { tx } from "@/lib/i18n";
// The single reusable bottom-sheet the app was missing — this exact pattern
// (backdrop + rounded-t-dialog + drag handle + slide-in-from-bottom) was
// previously copy-pasted independently in 9+ files with inconsistent details
// (some missing the drag handle, max-height varying 85dvh/90dvh/92dvh).
// Bakes in every mobile-modal fix already made this session: z-[60] (matches
// the app-wide fix so it never renders behind BottomNav), dvh (not vh),
// overflow-y-auto + min-h-0 on the scroll body (so the footer never gets
// pushed off-screen), and safe-area-aware bottom padding.
//
// Rendered via a portal straight into <body> — confirmed necessary, not
// defensive-programming: this component is meant to be usable from inside a
// page's header titleAction (AppShell's <header> has backdrop-blur-sm), and
// backdrop-filter — like transform/filter/perspective/will-change — creates
// a new containing block for position:fixed descendants. Without the
// portal, "fixed inset-0" resolves against the header's own small box
// instead of the viewport, so items-end pushes the (taller) card's bottom
// edge to the header's bottom edge and the rest of the card extends
// upward, off-screen — verified with Playwright against both WebKit and
// Chromium (identical bug in both, so not an engine quirk): the card's
// negative y-offset matched the header's height to the pixel.
interface BottomSheetProps {
    open: boolean;
    onClose: () => void;
    title?: string;
    children: React.ReactNode;
    footer?: React.ReactNode;
    className?: string;
    /** its layer — a picker (picker-box) opens over any window it was opened from, whatever that window's layer */
    layer?: string;
}

export default function BottomSheet({ open, onClose, title, children, footer, className, layer = "z-[60]" }: BottomSheetProps) {
    // document.body doesn't exist during SSR/the first client render before
    // hydration — mount-gate the portal target instead of reading it eagerly.
    const [mounted, setMounted] = useState(false);
    useEffect(() => { setMounted(true); }, []);

    // Escape closes it (desktop/keyboard), and it registers as a "back
    // target" so Android's hardware back button closes the topmost open
    // sheet instead of falling through to the WebView/app default (which,
    // with nothing in browser history to go back to, otherwise exits the
    // app outright).
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);
    useBackButtonClose(open, onClose);

    if (!open || !mounted) return null;

    return createPortal(
        <div
            className={`fixed inset-0 ${layer} bg-ink/50 backdrop-blur-sm flex items-end justify-center animate-in fade-in duration-200`}
            onClick={onClose}
        >
            <div
                className={cn(
                    "bg-white w-full sm:max-w-md sm:mb-6 rounded-t-dialog sm:rounded-dialog shadow-overlay overflow-hidden flex flex-col max-h-[90dvh] animate-in slide-in-from-bottom duration-300",
                    className
                )}
                style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="relative flex justify-center pt-3 pb-1 flex-shrink-0">
                    <div className="w-10 h-1 rounded-full bg-line-strong" />
                    {!title && (
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label={tx("סגור")}
                            className="absolute end-1.5 top-0.5 w-9 h-9 flex items-center justify-center text-ink-subtle hover:text-ink-muted"
                        >
                            ✕
                        </button>
                    )}
                </div>

                {title && (
                    <div className="px-5 pb-3 flex items-center justify-between flex-shrink-0 border-b border-line">
                        <h3 className="text-lg font-bold text-ink">{title}</h3>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label={tx("סגור")}
                            className="w-11 h-11 flex items-center justify-center text-ink-subtle hover:text-ink-muted -me-2"
                        >
                            ✕
                        </button>
                    </div>
                )}

                <div className="overflow-y-auto flex-1 min-h-0 p-5">
                    {children}
                </div>

                {footer && (
                    <div className="border-t border-line p-4 flex-shrink-0 bg-surface-muted">
                        {footer}
                    </div>
                )}
            </div>
        </div>,
        document.body
    );
}
