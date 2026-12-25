"use client";

import { useEffect, useState } from "react";
import { Download, Loader2, Nfc, Printer, RefreshCw } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";
import { clockQr, downloadClockCard, printClockCard } from "@/lib/clockCard";

import { tx } from "@/lib/i18n";
// The attendance clock on ניהול צוות (app/services/nfc_clock.py). BizControl turns it on for the business; then the
// owner (and a manager allowed the team) sees its barcode here — to print and hang at the door, or to write on an NFC
// sticker — and can replace it when it got out (owner, 2026-10-16). Everyone else sees only that it's on.

type Status = { included: boolean; on: boolean; link?: string | null; name?: string; from_opening?: boolean; opening?: string };

export default function ClockCode() {
    const [st, setSt] = useState<Status | null>(null);
    const [qr, setQr] = useState<string | null>(null);
    const [confirmRenew, setConfirmRenew] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => { apiFetch<Status>("/api/nfc/status").then(setSt).catch(() => {}); }, []);
    useEffect(() => { if (st?.link) clockQr(st.link).then(setQr); }, [st?.link]);

    const renew = async () => {
        setBusy(true);
        try {
            setSt(await apiFetch<Status>("/api/nfc/new-code", { method: "POST" }));
            setConfirmRenew(false);
            toast.success(tx("נוצר ברקוד חדש — הדפיסו ותלו אותו במקום הישן"));
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("הפעולה נכשלה"));
        } finally {
            setBusy(false);
        }
    };

    if (!st?.included) return null;
    const setFromOpening = async (on: boolean) => {
        try {
            setSt(await apiFetch<Status>("/api/nfc/from-opening", { method: "POST", body: JSON.stringify({ on }) }));
            toast.success(on ? tx("כניסה לפני שעת הפתיחה תיספר משעת הפתיחה") : tx("כל כניסה תיספר מרגע הכניסה"));
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("השמירה נכשלה"));
        }
    };
    // a worker due at the opening who clocks in early is paid from the opening (the owner, 2026-10-19)
    const opening = (
        <div className="flex items-center gap-3 rounded-card border border-line/70 bg-white px-4 py-3 shadow-raised">
            <p id="from-opening" className="flex-1 text-sm text-ink leading-relaxed">
                <b className="text-ink">{tx("כניסה מוקדמת נספרת מתחילת המשמרת")}</b>
                <span className="block text-xs text-ink-muted">{tx("מתחילת המשמרת של העובד/ת בסידור העבודה, ובלי משמרת בסידור — משעת הפתיחה (")}{st.opening ?? "08:00"}{tx("). שעת הכניסה עצמה נשמרת כמו שהייתה.")}</span>
            </p>
            <Switch checked={st.from_opening !== false} labelledBy="from-opening" onChange={setFromOpening} />
        </div>
    );
    if (!st.on) {
        return (<div className="space-y-4">{opening}
            <div className="flex items-start gap-3 bg-surface-muted border border-line rounded-card p-4 text-sm text-ink-muted leading-relaxed">
                <Nfc className="w-5 h-5 mt-0.5 shrink-0 text-ink-subtle" aria-hidden />
                <p>
                    <b className="text-ink">{tx("שעון נוכחות:")}</b> {tx("העובדים והמנהלים מחתימים כניסה ויציאה בכפתור \"כניסה\" שבראש המסך. רוצים ברקוד או מדבקה בכניסה, כדי שיחתימו רק כשהם באמת בעסק? פנו ל-BizControl.")}
                </p>
            </div>
        </div>);
    }
    return (<div className="space-y-4">{opening}
        <section className="bg-white rounded-card border border-success/25 shadow-raised p-5 space-y-4">
            <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-ink"><Nfc className="w-4.5 h-4.5 text-success" aria-hidden />{tx("שעון נוכחות — ברקוד בכניסה")}</h3>
                <p className="text-sm text-ink-muted mt-1 max-w-xl leading-relaxed">
                    {tx("העובדים והמנהלים מחתימים כניסה ויציאה בטלפון שלהם: סורקים במצלמה את הברקוד שתלוי בכניסה (או נוגעים במדבקה). כל אחד מחובר לחשבון שלו — כך המערכת יודעת מי נכנס ומי יצא. השעות נרשמות, ומי שמשולם לפי שעות — מקבל לפיהן.")}
                </p>
            </div>
            {st.link && (
                !qr ? <Loader2 className="w-6 h-6 text-success animate-spin" aria-label={tx("טוען")} /> : (
                    <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={qr} alt={tx("הברקוד להחתמת נוכחות")} className="w-44 h-44 rounded-control border border-line" />
                        <div className="flex flex-col gap-2 w-full sm:w-auto">
                            <button type="button" onClick={() => { if (!printClockCard(qr, st.name ?? "")) toast.error(tx("הדפדפן חסם את חלון ההדפסה")); }}
                                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-control bg-success hover:bg-success/90 text-white text-sm font-bold">
                                <Printer className="w-4 h-4" aria-hidden /> {tx("הדפסה")}
                            </button>
                            <button type="button" onClick={() => downloadClockCard(qr, st.name ?? "")}
                                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-control border border-line text-ink text-sm font-semibold hover:border-line-strong">
                                <Download className="w-4 h-4" aria-hidden /> {tx("שמירה כתמונה")}
                            </button>
                            {confirmRenew ? (
                                <div className="rounded-control border border-danger/25 bg-danger-soft/60 p-3 space-y-2 max-w-xs">
                                    <p className="text-sm text-ink">{tx("ברקוד חדש? הברקוד המודפס והמדבקה הישנים יפסיקו לעבוד מיד.")}</p>
                                    <div className="flex gap-2">
                                        <button type="button" disabled={busy} onClick={renew}
                                            className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-control bg-danger hover:bg-danger/90 text-white text-sm font-bold disabled:opacity-40">
                                            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} {tx("ליצור ברקוד חדש")}
                                        </button>
                                        <button type="button" onClick={() => setConfirmRenew(false)} className="min-h-10 px-3 text-sm text-ink-muted">{tx("חזרה")}</button>
                                    </div>
                                </div>
                            ) : (
                                <button type="button" onClick={() => setConfirmRenew(true)}
                                    className="inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-control border border-line text-ink text-sm font-semibold hover:border-line-strong">
                                    <RefreshCw className="w-4 h-4" aria-hidden /> {tx("ברקוד חדש")}
                                </button>
                            )}
                            <p className="text-xs text-ink-subtle max-w-xs">{tx("כדאי להחליף אם הברקוד צולם ויצא מהעסק — כדי שאף אחד לא יחתים מהבית.")}</p>
                        </div>
                    </div>
                )
            )}
            {/* the NFC sticker comes only from BizControl (the owner, 2026-10-19) — no instructions to write one here */}
            {st.link && <p className="text-xs text-ink-muted">{tx("רוצים גם מדבקת NFC בכניסה? מזמינים אותה מ-BizControl.")}</p>}
        </section>
    </div>);
}
