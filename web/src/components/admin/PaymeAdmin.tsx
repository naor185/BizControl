"use client";

import { useEffect, useState } from "react";
import { CreditCard, KeyRound, Trash2, Info } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";
import PasswordInput from "@/components/PasswordInput";
import { Switch } from "@/components/ui/switch";

import { tx, intl } from "@/lib/i18n";
// The superadmin's card for a business's PayMe clearing key (app/services/payme.py). The owner, 2026-12-13: "I take
// the API from them and put it in our system" — PayMe gives the key (the MPL) in the business's PayMe dashboard; it's
// pasted here, checked against PayMe, kept encrypted, and never shown again (only its last 4 characters).
// Stage 1: keeping and checking the key. Charging through it comes next.

type Payme = { connected: boolean; env: "live" | "sandbox" | null; tail: string | null; saved_at: string | null;
                public_key: boolean;        // the card fields' key — with it the payment pages take cards
                bit: boolean };             // PayMe's Bit (a QR on the till, the Bit app on a phone)

export default function PaymeAdmin({ studioId }: { studioId: string }) {
    const [payme, setPayme] = useState<Payme | null>(null);
    const [editing, setEditing] = useState(false);
    const [env, setEnv] = useState<"live" | "sandbox">("live");
    const [key, setKey] = useState("");
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [publicKey, setPublicKey] = useState("");
    const [editingPublic, setEditingPublic] = useState(false);

    useEffect(() => {
        apiFetch<Payme>(`/api/admin/studios/${studioId}/payme`).then(setPayme).catch(() => setPayme(null));
    }, [studioId]);

    const save = async () => {
        setBusy(true);
        setProblem(null);
        try {
            const p = await apiFetch<Payme>(`/api/admin/studios/${studioId}/payme`, {
                method: "POST", body: JSON.stringify({ seller_payme_id: key, env }),
            });
            setPayme(p);
            setKey("");
            setEditing(false);
            toast.success(tx("המפתח נבדק מול PayMe ונשמר"));
        } catch (e) {
            setProblem((e as Error)?.message || tx("שגיאה"));
        } finally {
            setBusy(false);
        }
    };

    const savePublic = async () => {
        setBusy(true);
        setProblem(null);
        try {
            setPayme(await apiFetch<Payme>(`/api/admin/studios/${studioId}/payme/public-key`, {
                method: "POST", body: JSON.stringify({ public_key: publicKey }),
            }));
            setPublicKey("");
            setEditingPublic(false);
            toast.success(tx("מפתח השדות המתארחים נשמר — דפי התשלום מקבלים עכשיו אשראי"));
        } catch (e) {
            setProblem((e as Error)?.message || tx("שגיאה"));
        } finally {
            setBusy(false);
        }
    };

    const toggleBit = async (on: boolean) => {
        setBusy(true);
        try {
            setPayme(await apiFetch<Payme>(`/api/admin/studios/${studioId}/payme/bit`, { method: "POST", body: JSON.stringify({ on }) }));
            toast.success(on ? tx("ביט דרך PayMe הופעל") : tx("ביט דרך PayMe כובה"));
        } catch (e) {
            toast.error((e as Error)?.message || tx("שגיאה"));
        } finally {
            setBusy(false);
        }
    };

    const remove = async () => {
        if (!confirm(tx("לנתק את PayMe מהעסק הזה? המפתח יימחק מהמערכת."))) return;
        setBusy(true);
        try {
            setPayme(await apiFetch<Payme>(`/api/admin/studios/${studioId}/payme`, { method: "DELETE" }));
            toast.success(tx("PayMe נותק — המפתח נמחק"));
        } catch (e) {
            toast.error((e as Error)?.message || tx("שגיאה"));
        } finally {
            setBusy(false);
        }
    };

    if (!payme) return null;
    const showForm = editing || !payme.connected;
    const envLabel = (v: string | null) => (v === "sandbox" ? tx("חשבון ניסיון") : tx("חשבון אמיתי"));

    return (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-50 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-gray-500" aria-hidden />
                <h2 className="text-sm font-semibold text-gray-700 flex-1">{tx("סליקת אשראי — PayMe")}</h2>
                {payme.connected
                    ? <span className="text-xs text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-semibold">{tx("מחובר")} · {envLabel(payme.env)}</span>
                    : <span className="text-xs text-gray-500 bg-gray-50 px-2 py-0.5 rounded-full font-medium">{tx("לא מחובר")}</span>}
            </div>

            <div className="p-4 space-y-3 text-sm">
                {payme.connected && !editing && (
                    <div className="flex flex-wrap items-center gap-2">
                        <KeyRound className="w-4 h-4 text-gray-400" aria-hidden />
                        <span className="text-gray-700">{tx("המפתח השמור מסתיים ב-")}<code dir="ltr" className="font-mono font-semibold">{payme.tail ?? "····"}</code></span>
                        {payme.saved_at && (
                            <span className="text-xs text-gray-400">· {tx("נשמר ב-{0}", { 0: new Date(payme.saved_at).toLocaleDateString(intl()) })}</span>
                        )}
                        <div className="flex gap-2 ms-auto">
                            <button type="button" onClick={() => { setEditing(true); setEnv(payme.env ?? "live"); setProblem(null); }}
                                className="min-h-10 px-3 rounded-lg border border-gray-200 text-xs font-semibold hover:bg-gray-50">
                                {tx("החלפת מפתח")}
                            </button>
                            <button type="button" onClick={remove} disabled={busy}
                                className="inline-flex items-center gap-1 min-h-10 px-3 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40">
                                <Trash2 className="w-3.5 h-3.5" aria-hidden /> {tx("ניתוק")}
                            </button>
                        </div>
                    </div>
                )}

                {payme.connected && !editing && (
                    <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-gray-600 flex-1">{tx("מפתח השדות המתארחים (לתשלום באשראי בדף שלנו)")}</span>
                            {payme.public_key
                                ? <span className="text-xs text-emerald-700 font-semibold">{tx("שמור — דפי התשלום מקבלים אשראי")}</span>
                                : <span className="text-xs text-amber-700 font-semibold">{tx("חסר — עוד אין תשלום באשראי")}</span>}
                            {payme.public_key && !editingPublic && (
                                <button type="button" onClick={() => setEditingPublic(true)} className="text-xs font-semibold text-gray-500 underline">{tx("החלפה")}</button>
                            )}
                        </div>
                        {(!payme.public_key || editingPublic) && (
                            <>
                                <p className="text-[11px] text-gray-500 leading-relaxed">
                                    {tx("ב-PayMe: ניהול ← API ואינטגרציה ← \"שדות מתארחים אישורי JSAPI\" ← מפתח API (לא ה-MPL).")}
                                </p>
                                <div className="flex gap-2">
                                    <input value={publicKey} onChange={e => { setPublicKey(e.target.value); setProblem(null); }}
                                        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" dir="ltr" autoComplete="off"
                                        aria-label={tx("מפתח השדות המתארחים")}
                                        className="flex-1 min-w-0 border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-black/10" />
                                    <button type="button" onClick={savePublic} disabled={busy || !publicKey.trim()}
                                        className="min-h-10 px-4 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40">
                                        {tx("שמירה")}
                                    </button>
                                </div>
                                {problem && <p role="alert" className="rounded-lg bg-red-50 border border-red-100 px-3 py-2 text-xs text-red-700">{problem}</p>}
                            </>
                        )}
                    </div>
                )}

                {payme.connected && !editing && (
                    <div className="flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3">
                        <span className="flex-1">
                            <span id={`payme-bit-${studioId}`} className="block text-xs font-semibold text-gray-600">{tx("ביט דרך PayMe (ברקוד בקופה, אפליקציה בטלפון)")}</span>
                            <span className="block text-[11px] text-gray-500">{tx("להדליק רק אחרי ש-Bit הותקן בחנות האפליקציות של PayMe")}</span>
                        </span>
                        <Switch checked={payme.bit} disabled={busy} labelledBy={`payme-bit-${studioId}`} onChange={toggleBit} />
                    </div>
                )}

                {showForm && (
                    <div className="space-y-3">
                        <p className="text-xs text-gray-600 leading-relaxed">
                            {tx("את המפתח (MPL) מעתיקים מהחשבון של העסק ב-PayMe: ניהול ← API ואינטגרציה. אם הדף הזה לא מופיע שם — מתקינים בחנות האפליקציות של PayMe את \"שירות API\".")}
                        </p>
                        <div role="radiogroup" aria-label={tx("סוג החשבון ב-PayMe")} className="grid grid-cols-2 gap-2">
                            {(["live", "sandbox"] as const).map(v => (
                                <button key={v} type="button" role="radio" aria-checked={env === v} onClick={() => setEnv(v)}
                                    className={`min-h-10 rounded-xl border text-xs font-semibold transition-colors ${env === v ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 text-gray-600 hover:bg-gray-50"}`}>
                                    {envLabel(v)}
                                </button>
                            ))}
                        </div>
                        <PasswordInput
                            value={key}
                            onChange={e => { setKey(e.target.value); setProblem(null); }}
                            placeholder={tx("הדביקו כאן את ה-MPL מ-PayMe")}
                            aria-label={tx("המפתח מ-PayMe (MPL)")}
                            autoComplete="off"
                            dir="ltr"
                            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-black/10"
                        />
                        {problem && <p role="alert" className="rounded-lg bg-red-50 border border-red-100 px-3 py-2 text-xs text-red-700">{problem}</p>}
                        <div className="flex gap-2">
                            <button type="button" onClick={save} disabled={busy || !key.trim()}
                                className="flex-1 min-h-10 py-2.5 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700 transition-colors disabled:opacity-40">
                                {busy ? tx("בודק מול PayMe…") : tx("בדיקה ושמירה")}
                            </button>
                            {editing && (
                                <button type="button" onClick={() => { setEditing(false); setKey(""); setProblem(null); }}
                                    className="min-h-10 px-4 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50">
                                    {tx("ביטול")}
                                </button>
                            )}
                        </div>
                    </div>
                )}

                <p className="flex items-start gap-1.5 text-[11px] text-gray-400 leading-relaxed">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden />
                    {tx("המפתחות נשמרים מוצפנים ולא מוצגים שוב. עם שני המפתחות, דפי התשלום (מקדמה וקישור לתשלום) מציגים תשלום באשראי.")}
                </p>
            </div>
        </div>
    );
}
