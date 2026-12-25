"use client";

import * as React from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { CircleCheck, CircleX, TriangleAlert, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { tx } from "@/lib/i18n";
import { toast as appToast } from "@/lib/toast";

// The app's one passing message (BizControl 2.0, Phase 2) — "נשמר", "נשלח", "השליחה נכשלה". It sits at the root of every
// page (app/layout), so a message shows on every page — the client's pay page too: lib/toast's messages were shown only
// where the app's frame was (its own GlobalToast — merged here and gone). Two ways in, one look: useToast() (React) and
// toast.success/error/info (lib/toast). The design system's look: a white card, a fine border, the meaning's icon and
// colour; read out to a screen reader (an error at once).

type ToastType = "success" | "error" | "warning" | "info";
interface Toast { id: string; message: string; type: ToastType }
interface ToastContextValue { toast: (message: string, type?: ToastType) => void }

const ToastContext = React.createContext<ToastContextValue | null>(null);
const SHOWN_MS = 5000;

const LOOK: Record<ToastType, { icon: React.ElementType; color: string }> = {
    success: { icon: CircleCheck, color: "text-success" },
    error: { icon: CircleX, color: "text-danger" },
    warning: { icon: TriangleAlert, color: "text-warning" },
    info: { icon: Info, color: "text-info" },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
    const [toasts, setToasts] = React.useState<Toast[]>([]);
    const still = useReducedMotion();

    const toast = React.useCallback((message: string, type: ToastType = "info") => {
        const id = Math.random().toString(36).slice(2);
        setToasts(prev => [...prev.slice(-3), { id, message, type }]);
        setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), SHOWN_MS);
    }, []);
    const remove = (id: string) => setToasts(prev => prev.filter(t => t.id !== id));

    // lib/toast's messages land here too — one place, every page
    React.useEffect(() => {
        appToast._register((msg, type) => toast(msg, type));
        return () => appToast._unregister();
    }, [toast]);

    return (
        <ToastContext.Provider value={{ toast }}>
            {children}
            {/* above the phone's bottom bar; at the bottom on a computer */}
            <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-[9999] mx-auto flex w-full max-w-sm flex-col items-center gap-2 px-4 md:bottom-6">
                <AnimatePresence mode="popLayout">
                    {toasts.map(t => {
                        const l = LOOK[t.type];
                        return (
                            <motion.div key={t.id} layout={!still}
                                initial={still ? false : { opacity: 0, y: 16, scale: 0.97 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={still ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.97 }}
                                transition={{ type: "spring", damping: 24, stiffness: 320 }}
                                role={t.type === "error" ? "alert" : "status"}
                                className={cn("pointer-events-auto flex w-full items-start gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-overlay")}>
                                <l.icon className={cn("mt-0.5 size-5 shrink-0", l.color)} aria-hidden />
                                <span className="flex-1 text-start text-body font-medium text-ink">{t.message}</span>
                                <button type="button" onClick={() => remove(t.id)} aria-label={tx("סגירה")}
                                    className="-me-1 grid size-7 shrink-0 place-items-center rounded-control text-ink-subtle hover:bg-surface-muted hover:text-ink">
                                    <X className="size-4" aria-hidden />
                                </button>
                            </motion.div>
                        );
                    })}
                </AnimatePresence>
            </div>
        </ToastContext.Provider>
    );
}

export function useToast() {
    const ctx = React.useContext(ToastContext);
    if (!ctx) throw new Error("useToast must be used inside ToastProvider");
    return ctx;
}
