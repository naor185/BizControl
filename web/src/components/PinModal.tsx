"use client";

import { useState, useEffect, useCallback } from "react";
import { apiFetch } from "@/lib/api";
import { useBackButtonClose } from "@/lib/backButtonStack";

import { Lock } from "lucide-react";
import { tx } from "@/lib/i18n";
type Mode = "verify" | "set" | "change";

type Props = {
    /** verify: the business owner's PIN, whoever types it — a discount at the till; set/change: one's own PIN */
    mode: Mode;
    onSuccess: () => void;
    onClose?: () => void;
    heading?: string;
    hint?: string;
};

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];

type ApiError = { message?: string };

export default function PinModal({ mode, onSuccess, onClose, heading, hint }: Props) {
    const [pin, setPin] = useState("");
    const [currentPin, setCurrentPin] = useState("");
    const [step, setStep] = useState<"verify" | "current" | "new" | "confirm">(
        mode === "change" ? "current" : mode === "set" ? "new" : "verify"
    );
    const [confirmPin, setConfirmPin] = useState("");
    const [error, setError] = useState("");
    const [shake, setShake] = useState(false);
    const [loading, setLoading] = useState(false);
    const [locked, setLocked] = useState(false);
    const [lockMessage, setLockMessage] = useState("");

    const activePin = step === "current" ? currentPin : step === "confirm" ? confirmPin : pin;
    const setActivePin = step === "current" ? setCurrentPin : step === "confirm" ? setConfirmPin : setPin;

    const triggerShake = useCallback(() => {
        setShake(true);
        setTimeout(() => setShake(false), 600);
    }, []);

    const handleDigit = useCallback((d: string) => {
        if (locked || loading) return;
        if (d === "⌫") {
            setActivePin(p => p.slice(0, -1));
            setError("");
            return;
        }
        if (!d) return;
        setActivePin(p => {
            if (p.length >= 4) return p;
            return p + d;
        });
        setError("");
    }, [locked, loading, setActivePin]);

    // Keyboard support
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key >= "0" && e.key <= "9") handleDigit(e.key);
            else if (e.key === "Backspace") handleDigit("⌫");
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [handleDigit]);

    // Auto-submit when 4 digits entered
    useEffect(() => {
        if (activePin.length === 4) {
            const t = setTimeout(() => handleSubmit(), 200);
            return () => clearTimeout(t);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activePin]);

    // No isOpen prop — the parent mounts this component only while it's
    // meant to be shown, so "mounted" is "open." When there's no onClose
    // (a mandatory PIN check the user can't dismiss), the back press is
    // still consumed here as a no-op — it must not fall through and exit
    // the app out from under an unfinished PIN entry.
    useBackButtonClose(true, onClose ?? (() => {}));

    const handleSubmit = async () => {
        if (loading) return;
        const target = activePin;
        if (target.length < 4) return;

        if (step === "current") {
            setCurrentPin(target);
            setStep("new");
            setPin("");
            return;
        }

        if (step === "new") {
            setPin(target);
            setStep("confirm");
            setConfirmPin("");
            return;
        }

        if (step === "confirm") {
            if (target !== pin) {
                setError(tx("הקודים אינם תואמים"));
                triggerShake();
                setConfirmPin("");
                return;
            }
        }

        setLoading(true);
        setError("");

        try {
            if (mode === "verify") {
                await apiFetch("/api/security/pin/verify-owner", { method: "POST", body: JSON.stringify({ pin: target }) });
                onSuccess();
            } else {
                await apiFetch("/api/security/pin/set", {
                    method: "POST",
                    body: JSON.stringify({
                        pin: mode === "change" ? pin : target,
                        current_pin: mode === "change" ? currentPin : undefined,
                    }),
                });
                onSuccess();
            }
        } catch (e: unknown) {
            const err = e as ApiError;
            const msg = err.message || tx("שגיאה");
            if (msg.includes("נעול")) {
                setLocked(true);
                setLockMessage(msg);
            } else {
                setError(msg);
                triggerShake();
            }
            setActivePin("");
        } finally {
            setLoading(false);
        }
    };

    const stepLabel = {
        verify: tx("הזן PIN"),
        current: tx("PIN נוכחי"),
        new: tx("PIN חדש"),
        confirm: tx("אשר PIN"),
    }[step];

    const stepHint = {
        verify: hint ?? tx("הזן את ה-PIN של בעל העסק"),
        current: tx("הזן את ה-PIN הנוכחי שלך"),
        new: tx("בחר PIN חדש (4 ספרות)"),
        confirm: tx("הזן שוב את ה-PIN החדש לאישור"),
    }[step];

    const currentDots = step === "current" ? currentPin : step === "confirm" ? confirmPin : pin;

    return (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-ink/60 backdrop-blur-sm"
                onClick={onClose}
            />

            {/* Modal */}
            <div className={`relative w-full sm:w-96 bg-white sm:rounded-dialog rounded-t-dialog shadow-overlay overflow-hidden transition-all ${shake ? "animate-[shake_0.5s_ease-in-out]" : ""}`}
                style={{ boxShadow: "0 25px 60px -12px rgba(0,0,0,0.4)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>

                {/* Top bar */}
                <div className="h-1 w-full bg-brand" />

                {/* Header */}
                <div className="pt-7 pb-4 px-6 text-center">
                    <div className="w-14 h-14 bg-brand rounded-card flex items-center justify-center mx-auto mb-4 shadow-raised">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" className="text-on-brand">
                            <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="2" fill="none" />
                            <path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                            <circle cx="12" cy="16" r="1.5" fill="currentColor" />
                        </svg>
                    </div>
                    <h2 className="text-lg font-bold text-ink">{heading ?? tx("קוד PIN")}</h2>
                    <p className="text-sm text-ink-muted mt-1">{stepHint}</p>

                    {/* Step indicator for set/change */}
                    {(mode === "set" || mode === "change") && (
                        <div className="flex justify-center gap-2 mt-3">
                            {(mode === "change" ? ["current", "new", "confirm"] : ["new", "confirm"]).map((s, i) => (
                                <div key={s} className={`h-1 w-8 rounded-full transition-colors ${
                                    (mode === "change" ? ["current", "new", "confirm"] : ["new", "confirm"]).indexOf(step) >= i
                                        ? "bg-brand" : "bg-line"
                                }`} />
                            ))}
                        </div>
                    )}
                </div>

                {/* PIN dots */}
                <div className="flex justify-center gap-5 py-5">
                    {[0, 1, 2, 3].map(i => (
                        <div
                            key={i}
                            className={`w-4 h-4 rounded-full border-2 transition-all duration-150 ${
                                currentDots.length > i
                                    ? "bg-brand border-brand-text scale-110"
                                    : "bg-transparent border-line-strong"
                            }`}
                        />
                    ))}
                </div>

                {/* Error */}
                {error && (
                    <div className="mx-6 mb-3 text-center text-sm font-medium text-danger bg-danger-soft rounded-control py-2 px-3">
                        {error}
                    </div>
                )}

                {locked && (
                    <div className="mx-6 mb-3 text-center text-sm font-medium text-warning bg-warning-soft rounded-control py-3 px-3 space-y-1">
                        <div className="font-bold flex items-center justify-center gap-1.5"><Lock className="h-4 w-4 shrink-0" aria-hidden />{lockMessage}</div>
                    </div>
                )}

                {/* Numeric pad */}
                {!locked && (
                    <div className="grid grid-cols-3 gap-2 px-6 pb-6" dir="ltr">
                        {DIGITS.map((d, i) => (
                            <button
                                key={i}
                                onClick={() => handleDigit(d)}
                                disabled={loading || !d && d !== "0"}
                                className={`
                                    h-16 rounded-card text-xl font-semibold transition-all active:scale-90
                                    ${d === "⌫"
                                        ? "bg-surface-muted text-ink-muted hover:bg-line"
                                        : d === ""
                                            ? ""
                                            : "bg-surface-muted text-ink hover:bg-brand-soft hover:text-brand-text hover:border hover:border-brand/25 shadow-raised"
                                    }
                                    ${loading ? "opacity-50 cursor-not-allowed" : ""}
                                `}
                            >
                                {loading && d === "0" ? (
                                    <span className="inline-block w-5 h-5 border-2 border-brand/25 border-t-brand-text rounded-full animate-spin" />
                                ) : d}
                            </button>
                        ))}
                    </div>
                )}

                {/* Footer: cancel + forgot */}
                <div className="border-t border-line px-6 py-4 flex justify-between items-center">
                    {onClose ? (
                        <button onClick={onClose} className="text-sm text-ink-subtle hover:text-ink-muted transition-colors">
                            {tx("ביטול")}
                        </button>
                    ) : <span />}
                    {mode === "verify" && (
                        <span className="text-xs text-ink-subtle">{tx("5 ניסיונות מקסימום")}</span>
                    )}
                </div>
            </div>

            <style jsx global>{`
                @keyframes shake {
                    0%, 100% { transform: translateX(0); }
                    10%, 50%, 90% { transform: translateX(-8px); }
                    30%, 70% { transform: translateX(8px); }
                }
            `}</style>
        </div>
    );
}
