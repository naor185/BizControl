"use client";

import { useEffect, useState } from "react";
import { Printer, RefreshCw, Loader2, QrCode } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";
import { BIZFIND_URL } from "@/lib/config";

import { tx } from "@/lib/i18n";
// The business's check-in code (GET /api/classes/checkin-code): a QR code of its BizFind check-in page with a
// secret key — printed and hung at the entrance. Clients scan it signed in on BizFind: a booked class starting
// now is marked as attended (app/services/class_checkin.py). Replacing it makes old prints stop working.

type Code = { slug: string; name: string; key: string };

export default function CheckinCode() {
    const [code, setCode] = useState<Code | null>(null);
    const [qr, setQr] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [confirmRenew, setConfirmRenew] = useState(false);
    const url = code && BIZFIND_URL ? `${BIZFIND_URL}/b/${code.slug}/checkin?k=${encodeURIComponent(code.key)}` : null;

    useEffect(() => {
        apiFetch<Code>("/api/classes/checkin-code").then(setCode).catch(e => setError(e instanceof Error ? e.message : tx("הטעינה נכשלה")));
    }, []);
    useEffect(() => {
        if (!url) return;
        import("qrcode").then(m => m.default.toDataURL(url, { width: 640, margin: 1, errorCorrectionLevel: "M" })).then(setQr);
    }, [url]);

    const renew = async () => {
        setBusy(true);
        try {
            setCode(await apiFetch<Code>("/api/classes/checkin-code/renew", { method: "POST" }));
            setConfirmRenew(false);
            toast.success(tx("נוצר קוד חדש — הדפיסו ותלו אותו במקום הישן"));
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("הפעולה נכשלה"));
        } finally {
            setBusy(false);
        }
    };

    const print = () => {
        if (!qr || !code) return;
        const w = window.open("", "_blank", "width=720,height=900");
        if (!w) { toast.error("הדפדפן חסם את חלון ההדפסה"); return; }
        const esc = (t: string) => t.replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[ch] as string));
        w.document.write(`<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><title>צ׳ק-אין · ${esc(code.name)}</title>
<style>body{font-family:Arial,sans-serif;text-align:center;padding:40px;color:#111}h1{font-size:34px;margin:0 0 8px}p{font-size:20px;margin:0 0 28px;color:#333}img{width:420px;height:420px}small{display:block;margin-top:24px;font-size:15px;color:#555}</style>
</head><body><h1>${esc(code.name)}</h1><p>סורקים בכניסה — צ׳ק-אין לשיעור</p><img src="${qr}" alt="קוד צ׳ק-אין"><small>פותחים את המצלמה בטלפון, מכוונים לקוד ומתחברים עם מספר הטלפון.</small>
<script>window.onload=function(){window.print()}</script></body></html>`);
        w.document.close();
    };

    if (error) {
        return <p className="text-sm text-ink-muted bg-surface-muted border border-line rounded-control px-4 py-3">{error.includes("הרשאה") ? tx("קוד הצ׳ק-אין — לבעלים או למנהל.") : error}</p>;
    }
    return (
        <section className="bg-white rounded-card border border-line/70 shadow-raised p-5 space-y-4">
            <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-ink"><QrCode className="w-4.5 h-4.5 text-brand-text" aria-hidden />{tx("קוד צ׳ק-אין לכניסה")}</h3>
                <p className="text-sm text-ink-muted mt-1 max-w-xl">
                    {tx("מדפיסים ותולים בכניסה. הלקוח סורק בטלפון ומסומן/ת \"הגיע/ה\" לשיעור שנרשם/ה אליו. מתי אפשר לסרוק ומה קורה כשאין הרשמה — בלשונית הכללים, תחת \"צ׳ק-אין בכניסה\".")}
                </p>
            </div>
            {!BIZFIND_URL ? (
                <p className="text-sm text-warning bg-warning-soft rounded-control px-3 py-2">{tx("כתובת BizFind לא מוגדרת במערכת — פנו לתמיכה של BizControl.")}</p>
            ) : !qr ? (
                <Loader2 className="w-6 h-6 text-brand-text animate-spin" aria-label={tx("טוען")} />
            ) : (
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qr} alt={tx("קוד צ׳ק-אין לכניסה")} className="w-56 h-56 rounded-control border border-line" />
                    <div className="flex flex-col gap-2 w-full sm:w-auto">
                        <button type="button" onClick={print}
                            className="inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-control bg-brand hover:bg-brand-hover text-on-brand text-sm font-bold">
                            <Printer className="w-4 h-4" aria-hidden /> {tx("הדפסה")}
                        </button>
                        {confirmRenew ? (
                            <div className="rounded-control border border-danger/25 bg-danger-soft/60 p-3 space-y-2 max-w-xs">
                                <p className="text-sm text-ink">{tx("קוד חדש? הקוד המודפס הישן יפסיק לעבוד מיד.")}</p>
                                <div className="flex gap-2">
                                    <button type="button" disabled={busy} onClick={renew}
                                        className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-control bg-danger hover:bg-danger/90 text-white text-sm font-bold disabled:opacity-40">
                                        {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} {tx("ליצור קוד חדש")}
                                    </button>
                                    <button type="button" onClick={() => setConfirmRenew(false)} className="min-h-10 px-3 text-sm text-ink-muted">{tx("חזרה")}</button>
                                </div>
                            </div>
                        ) : (
                            <button type="button" onClick={() => setConfirmRenew(true)}
                                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-control border border-line text-ink text-sm font-semibold hover:border-line-strong">
                                <RefreshCw className="w-4 h-4" aria-hidden /> {tx("החלפת הקוד")}
                            </button>
                        )}
                        <p className="text-xs text-ink-subtle max-w-xs">{tx("כדאי להחליף אם הקוד צולם והופץ מחוץ לעסק.")}</p>
                    </div>
                </div>
            )}
        </section>
    );
}
