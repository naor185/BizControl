"use client";

import AfterMount from "@/components/AfterMount";
import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import PasswordInput from "@/components/PasswordInput";

import { tx } from "@/lib/i18n";
function SetPasswordContent() {
    const router = useRouter();
    const sp = useSearchParams();
    const token = sp.get("token") || "";

    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    async function onSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (password !== confirm) { setErr(tx("הסיסמאות אינן תואמות")); return; }
        if (password.length < 6) { setErr(tx("הסיסמה חייבת להכיל לפחות 6 תווים")); return; }
        setErr(null);
        setLoading(true);
        try {
            await apiFetch("/api/auth/set-password", {
                method: "POST",
                auth: false,
                body: JSON.stringify({ token, new_password: password }),
            });
            setSuccess(true);
            setTimeout(() => router.replace("/login"), 3000);
        } catch (e: any) {
            setErr(e?.message || tx("הקישור לא תקין או פג תוקף"));
        } finally {
            setLoading(false);
        }
    }

    if (!token) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <p className="text-red-600 text-lg">{tx("קישור לא תקין")}</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-canvas">
            <div className="bg-surface rounded-2xl shadow-raised border border-line p-8 w-full max-w-md">
                <h1 className="text-2xl font-bold text-center mb-2">{tx("הגדרת סיסמה חדשה")}</h1>
                <p className="text-center text-ink-muted mb-6">{tx("בחר סיסמה אישית לחשבון שלך")}</p>

                {success ? (
                    <div className="text-center">
                        <p className="text-green-600 font-semibold text-lg">{tx("✓ הסיסמה עודכנה בהצלחה!")}</p>
                        <p className="text-ink-muted mt-2">{tx("מועבר לדף ההתחברות...")}</p>
                    </div>
                ) : (
                    <form onSubmit={onSubmit} className="flex flex-col gap-4">
                        <div className="flex flex-col gap-1">
                            <label className="text-sm font-medium text-start">{tx("סיסמה חדשה")}</label>
                            <PasswordInput
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                className="w-full border rounded-lg px-4 py-3 text-start focus:outline-none focus:ring-2 focus:ring-brand-text"
                                placeholder={tx("לפחות 6 תווים")}
                                required
                            />
                        </div>
                        <div className="flex flex-col gap-1">
                            <label className="text-sm font-medium text-start">{tx("אישור סיסמה")}</label>
                            <PasswordInput
                                value={confirm}
                                onChange={e => setConfirm(e.target.value)}
                                className="w-full border rounded-lg px-4 py-3 text-start focus:outline-none focus:ring-2 focus:ring-brand-text"
                                placeholder={tx("הכנס שוב את הסיסמה")}
                                required
                            />
                        </div>
                        {err && <p className="text-red-500 text-sm text-start">{err}</p>}
                        <button
                            type="submit"
                            disabled={loading}
                            className="bg-brand text-on-brand rounded-lg py-3 font-semibold hover:bg-brand-hover transition disabled:opacity-50"
                        >
                            {loading ? tx("מעדכן...") : tx("שמור סיסמה")}
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
}

export default function SetPasswordPage() {
    return (
        <AfterMount><Suspense>
            <SetPasswordContent />
        </Suspense></AfterMount>
    );
}
