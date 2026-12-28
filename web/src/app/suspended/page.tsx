"use client";

import AfterMount from "@/components/AfterMount";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Hourglass, Lock, Mail, MessageCircle, Trash2 } from "lucide-react";
import { clearToken } from "@/lib/api";
import { isNativeApp } from "@/lib/platform";
import { WHEN_EXPIRED } from "@/lib/planConsequences";
import { BIZFIND_URL } from "@/lib/config";

import { tx } from "@/lib/i18n";
function SuspendedContent() {
    const sp = useSearchParams();
    const reason = sp.get("reason");
    const isExpired = reason === "expired";
    const isListing = reason === "listing";
    const isDeleted = reason === "deleted";          // the owner deleted the business from the app
    // Apple: inside the app nothing asks to renew or buy — the contact stays, as plain contact
    const [isNative] = useState(() => isNativeApp());

    function logout() {
        clearToken();
        window.location.href = "/login";
    }

    return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-canvas p-6">
            <div className="w-full max-w-sm text-center animate-page-in">

                <div className="w-20 h-20 rounded-dialog bg-white border border-line shadow-raised flex items-center justify-center mx-auto mb-6">
                    {isDeleted ? <Trash2 className="h-9 w-9 text-ink-muted" /> : (isExpired || isListing) ? <Hourglass className="h-9 w-9 text-ink-muted" /> : <Lock className="h-9 w-9 text-ink-muted" />}
                </div>

                <h1 className="text-2xl font-bold text-ink mb-2">
                    {isListing ? tx("היומן אינו פעיל") : isDeleted ? tx("העסק נמחק") : isExpired ? tx("המנוי הסתיים") : tx("החשבון הושהה")}
                </h1>
                <p className="text-ink-muted text-sm leading-relaxed mb-5">
                    {isListing ? tx("הכרטיס שלכם ב-BizFind נשמר. נתוני הניהול לא נמחקים.") : isDeleted
                        ? tx("העסק נמחק לבקשתך, וכל הנתונים יימחקו לצמיתות 30 יום אחרי הבקשה. התחרטתם? פנו אלינו לפני כן.")
                        : isExpired
                        ? (isNative ? tx("תוקף המנוי שלך פג.") : tx("תוקף המנוי שלך פג. עד לחידוש:"))
                        : tx("החשבון הושהה זמנית. לפרטים ולסיוע, פנה אלינו.")}
                </p>

                {isListing && !isNative && (
                    <a href={(BIZFIND_URL || "https://find.biz-control.com") + "/studio/login"} className="block rounded-control bg-white border border-line p-4 mb-5 text-sm font-bold">
                        {tx("כניסה לכרטיס העסקי")}
                    </a>
                )}
                {isExpired && !isNative && (
                    <ul className="bg-white rounded-dialog border border-line shadow-raised p-5 mb-5 space-y-2.5 text-start text-sm text-ink-muted leading-relaxed list-disc list-inside marker:text-ink-subtle">
                        {WHEN_EXPIRED.map(line => <li key={line}>{tx(line)}</li>)}
                    </ul>
                )}

                <div className="bg-white rounded-dialog border border-line shadow-raised p-5 mb-5 space-y-2.5 text-start">
                    <p className="text-xs font-bold text-ink-subtle uppercase tracking-widest mb-3">{isDeleted || isNative ? tx("יצירת קשר") : tx("יצירת קשר לחידוש")}</p>

                    <a
                        href="https://wa.me/972528518805"
                        className="flex items-center gap-3 p-3.5 rounded-card bg-success-soft hover:bg-success/15 transition-colors"
                    >
                        <MessageCircle className="h-6 w-6 text-success shrink-0" />
                        <div>
                            <div className="text-sm font-semibold text-success">WhatsApp</div>
                            <div className="text-xs text-success">{isDeleted || isNative ? tx("שלחו לנו הודעה") : tx("שלח הודעה לחידוש מיידי")}</div>
                        </div>
                    </a>

                    <a
                        href="mailto:ncbilutattoo@gmail.com"
                        className="flex items-center gap-3 p-3.5 rounded-card bg-surface-muted hover:bg-line/70 transition-colors"
                    >
                        <Mail className="h-6 w-6 text-ink-muted shrink-0" />
                        <div>
                            <div className="text-sm font-semibold text-ink">{tx("אימייל")}</div>
                            <div className="text-xs text-ink-muted font-mono" dir="ltr">ncbilutattoo@gmail.com</div>
                        </div>
                    </a>
                </div>

                <button
                    onClick={logout}
                    className="text-xs text-ink-subtle hover:text-ink-muted transition-colors"
                >
                    {tx("התנתקות וחזרה להתחברות")}
                </button>
            </div>
        </div>
    );
}

export default function SuspendedPage() {
    return (
        <AfterMount><Suspense fallback={
            <div className="min-h-screen flex items-center justify-center bg-canvas">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-ink-subtle" />
            </div>
        }>
            <SuspendedContent />
        </Suspense></AfterMount>
    );
}
