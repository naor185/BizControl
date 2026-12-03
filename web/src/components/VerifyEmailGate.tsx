"use client";

import { useEffect, useRef, useState } from "react";
import { LogOut, Mail, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useLang } from "./LanguageProvider";

/** A business that signed up from 2026-12-03 on works only after its e-mail is verified — the 6-digit code from the
 *  e-mail is typed here (the owner, 2026-12-03: a phone's mail app didn't open the link). The link in the e-mail still
 *  works too: coming back to the app checks again. Server: api/auth_routes verify-code, services/email_verify. */
export default function VerifyEmailGate({ email, onVerified, onLogout }: {
    email?: string | null;
    onVerified: () => void;
    onLogout: () => void;
}) {
    const { tr, dir } = useLang();
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [sendState, setSendState] = useState<"idle" | "sending" | "sent">("idle");
    const [wait, setWait] = useState(0);               // seconds until another code can be asked for
    const input = useRef<HTMLInputElement>(null);

    // verified with the link meanwhile (in the browser) — back in the app, it opens
    useEffect(() => {
        const check = () => {
            if (document.visibilityState !== "visible") return;
            apiFetch<{ email_verified?: boolean }>("/api/auth/me")
                .then(r => { if (r.email_verified) onVerified(); }).catch(() => {});
        };
        document.addEventListener("visibilitychange", check);
        return () => document.removeEventListener("visibilitychange", check);
    }, [onVerified]);

    useEffect(() => {
        if (wait <= 0) return;
        const id = setTimeout(() => setWait(w => w - 1), 1000);
        return () => clearTimeout(id);
    }, [wait]);

    async function submit(value: string) {
        if (value.length !== 6 || busy) return;
        setBusy(true);
        setError("");
        try {
            await apiFetch("/api/auth/verify-code", { method: "POST", body: JSON.stringify({ code: value }) });
            onVerified();
        } catch (e) {
            setError(e instanceof Error ? e.message : tr("האימות נכשל"));
            setCode("");
            input.current?.focus();
        } finally {
            setBusy(false);
        }
    }

    async function resend() {
        setSendState("sending");
        setError("");
        try {
            await apiFetch("/api/auth/resend-verification", { method: "POST" });
            setSendState("sent");
            setWait(60);
            setCode("");
            input.current?.focus();
        } catch (e) {
            setSendState("idle");
            setError(e instanceof Error ? e.message : tr("השליחה נכשלה"));
        }
    }

    return (
        <div dir={dir} className="min-h-screen bg-[var(--background)] flex items-center justify-center p-4"
            style={{ paddingTop: "max(1rem, env(safe-area-inset-top, 0px))" }}>
            <div className="w-full max-w-sm bg-white rounded-3xl border border-slate-100 shadow-sm p-6 text-center">
                <img src="/logo.png" alt="BizControl" className="mx-auto w-28 h-auto mb-5" />
                <div className="mx-auto w-12 h-12 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center mb-3">
                    <Mail className="w-6 h-6" aria-hidden />
                </div>
                <h1 className="text-xl font-bold text-slate-900 text-balance">{tr("נשאר רק לאמת את המייל")}</h1>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    {tr("שלחנו קוד של 6 ספרות אל")}{" "}
                    <span className="font-semibold text-slate-800 break-all" dir="ltr">{email}</span>
                    <br />{tr("הקלידו אותו כאן כדי להתחיל לעבוד במערכת.")}
                </p>

                <form className="mt-5" onSubmit={e => { e.preventDefault(); submit(code); }}>
                    <label htmlFor="verify-code" className="sr-only">{tr("קוד האימות")}</label>
                    <input
                        id="verify-code"
                        ref={input}
                        value={code}
                        onChange={e => {
                            const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                            setCode(v);
                            setError("");
                            if (v.length === 6) submit(v);           // the sixth digit sends it
                        }}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        autoFocus
                        dir="ltr"
                        placeholder="••••••"
                        className="w-full text-center text-3xl font-bold tracking-[0.5em] tabular-nums rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3.5 text-slate-900 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-400"
                    />
                    {error && <p role="alert" className="text-sm text-red-600 mt-2">{error}</p>}
                    {sendState === "sent" && !error && <p className="text-sm text-emerald-700 mt-2">{tr("נשלח קוד חדש — הקוד הקודם כבר לא תקף")}</p>}
                    <button type="submit" disabled={code.length !== 6 || busy}
                        className="mt-4 w-full rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-bold py-3 transition-colors disabled:opacity-40">
                        {busy ? tr("בודק…") : tr("אימות")}
                    </button>
                </form>

                <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
                    <p className="text-xs text-slate-500">{tr("לא מוצאים את המייל? בדקו גם בתיקיית הספאם.")}</p>
                    <button type="button" onClick={resend} disabled={sendState === "sending" || wait > 0}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-800 disabled:text-slate-400">
                        <RefreshCw className={`w-4 h-4 ${sendState === "sending" ? "animate-spin" : ""}`} aria-hidden />
                        {wait > 0 ? tr("אפשר לבקש קוד חדש בעוד {0} שניות", { 0: String(wait) }) : tr("שלחו לי קוד חדש")}
                    </button>
                </div>

                <button type="button" onClick={onLogout}
                    className="mt-4 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-600">
                    <LogOut className="w-3.5 h-3.5" aria-hidden /> {tr("התנתקות")}
                </button>
            </div>
        </div>
    );
}
