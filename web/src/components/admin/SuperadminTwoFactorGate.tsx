"use client";
// Two-step sign-in is a must for the superadmin (the commercial plan, phase 0, S04 — 2026-12-25). A superadmin without
// it sees only this, right after the password: scan the QR, type the code, and the screens open — no one is locked out.
// The server refuses the superadmin's API without it too (superadmin_routes.require_superadmin) — this screen is the
// way in, not the guard. The same setup as the business's own two-step switch (/api/auth/2fa/setup · /enable).
import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { tx } from "@/lib/i18n";

export default function SuperadminTwoFactorGate({ children }: { children: React.ReactNode }) {
    const [needs, setNeeds] = useState<boolean | null>(null);
    const [secret, setSecret] = useState<string | null>(null);
    const [qr, setQr] = useState<string | null>(null);
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    useEffect(() => {
        apiFetch<{ needs_2fa_setup?: boolean }>("/api/auth/me")
            .then(me => setNeeds(Boolean(me.needs_2fa_setup)))
            .catch(() => setNeeds(false));          // not signed in etc. — the page itself handles that
    }, []);

    if (needs === null) return null;
    if (!needs) return <>{children}</>;

    async function start() {
        setBusy(true); setErr(null);
        try {
            const d = await apiFetch<{ secret: string; otpauth_uri: string }>("/api/auth/2fa/setup");
            setSecret(d.secret);
            const QRCode = (await import("qrcode")).default;
            setQr(await QRCode.toDataURL(d.otpauth_uri, { width: 320, margin: 1 }));
        } catch {
            setErr(tx("שגיאה בטעינת ה-QR"));
        } finally {
            setBusy(false);
        }
    }

    async function enable() {
        if (!secret) return;
        setBusy(true); setErr(null);
        try {
            await apiFetch("/api/auth/2fa/enable", { method: "POST", body: JSON.stringify({ secret, code }) });
            window.location.reload();                 // the screens load again, now allowed
        } catch (e: unknown) {
            setErr(e instanceof Error ? e.message : tx("קוד שגוי"));
            setBusy(false);
        }
    }

    return (
        <div dir="rtl" className="min-h-screen bg-[#050A1A] text-white flex items-center justify-center p-6">
            <div className="w-full max-w-md bg-white/5 border border-white/10 rounded-2xl p-7 space-y-5">
                <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300"><ShieldCheck className="h-6 w-6" aria-hidden /></div>
                    <div>
                        <h1 className="text-lg font-bold">{tx("אימות דו-שלבי לסופר אדמין")}</h1>
                        <p className="text-slate-400 text-sm mt-0.5">{tx("חובה לפני הכניסה — פעם אחת, כדקה.")}</p>
                    </div>
                </div>
                {!qr ? (
                    <>
                        <p className="text-slate-300 text-sm">{tx("צריך אפליקציית אימות בטלפון — Google Authenticator או Authy. אחרי ההפעלה, בכל כניסה יתבקש קוד מהאפליקציה.")}</p>
                        <button type="button" onClick={start} disabled={busy}
                            className="w-full rounded-xl bg-white text-[#0B1226] font-bold py-3 disabled:opacity-50">
                            {busy ? tx("טוען...") : tx("הפעלת אימות דו-שלבי")}
                        </button>
                    </>
                ) : (
                    <>
                        <p className="text-slate-300 text-sm">{tx("סרוק את ה-QR באפליקציית אימות (Google Authenticator / Authy):")}</p>
                        <img src={qr} alt={tx("קוד QR להפעלת אימות דו-שלבי")} className="w-48 h-48 rounded-xl bg-white p-2 mx-auto" />
                        <p className="text-xs text-slate-400 font-mono break-all">{tx("או הכנס ידנית: ")}<span className="font-bold text-slate-200">{secret}</span></p>
                        <div className="flex gap-3">
                            <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} dir="ltr"
                                value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))}
                                placeholder={tx("הכנס קוד 6 ספרות")} aria-label={tx("הכנס קוד 6 ספרות")}
                                className="flex-1 bg-black/30 border border-white/15 rounded-xl px-4 py-2.5 text-center font-mono text-lg tracking-widest outline-none focus:ring-2 focus:ring-white/30" />
                            <button type="button" onClick={enable} disabled={busy || code.length !== 6}
                                className="rounded-xl bg-white text-[#0B1226] font-bold px-5 disabled:opacity-50">
                                {tx("אישור")}
                            </button>
                        </div>
                    </>
                )}
                {err && <p role="alert" className="text-sm text-red-300">{err}</p>}
                <p className="text-xs text-slate-500">{tx("איבדת את הטלפון? אפשר לאפס רק דרך שינוי חד-פעמי בשרת, באישור הבעלים.")}</p>
            </div>
        </div>
    );
}
