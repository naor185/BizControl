"use client";
import { errorText } from "@/lib/api";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

import { tx, speakBusiness, langHeader } from "@/lib/i18n";
import AfterMount from "@/components/AfterMount";
import { CheckCircle2, CreditCard, Gift, Heart, ArrowLeft } from "lucide-react";
const API = (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE || "").replace(/^http:\/\//, "https://");

type ShopInfo = {
    studio_name: string;
    logo_url: string | null;
    logo_filename: string | null;
    bit_link: string | null;
    paybox_link: string | null;
    min_amount_cents: number;
    max_amount_cents: number;
    locale?: string;            // the business's language — the page speaks it
};

const ALL_PRESETS = [100, 200, 300, 500];

// in the browser only: the page speaks the business's language, which the server's first page doesn't know
export default function GiftCardShopPage() {
    return <AfterMount><GiftCardShop /></AfterMount>;
}

function GiftCardShop() {
    const params = useParams();
    const studioId = params.studioId as string;

    const [info, setInfo] = useState<ShopInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadErr, setLoadErr] = useState<string | null>(null);

    const [amount, setAmount] = useState<number | null>(null);
    const [customAmount, setCustomAmount] = useState("");
    const [recipientName, setRecipientName] = useState("");
    const [recipientPhone, setRecipientPhone] = useState("");
    const [personalMessage, setPersonalMessage] = useState("");
    const [buyerName, setBuyerName] = useState("");
    const [buyerEmail, setBuyerEmail] = useState("");
    const [buyerPhone, setBuyerPhone] = useState("");
    const [deliverTo, setDeliverTo] = useState<"buyer" | "recipient">("buyer");

    const [submitting, setSubmitting] = useState(false);
    const [submitErr, setSubmitErr] = useState<string | null>(null);
    const [orderedAmountIls, setOrderedAmountIls] = useState<number | null>(null);
    const [orderedBonusIls, setOrderedBonusIls] = useState<number>(0);

    useEffect(() => {
        if (!studioId) return;
        fetch(`${API}/api/public/gift-cards/shop/${studioId}`)
            .then(r => r.ok ? r.json() : r.json().catch(() => ({})).then(b => Promise.reject({ status: r.status, detail: b?.detail })))
            .then((data: ShopInfo) => {
                speakBusiness(data.locale);
                setInfo(data);
                const minIls = (data.min_amount_cents || 100) / 100;
                const maxIls = data.max_amount_cents ? data.max_amount_cents / 100 : Infinity;
                const valid = ALL_PRESETS.filter(a => a >= minIls && a <= maxIls);
                setAmount(valid.length > 0 ? valid[0] : minIls);
            })
            .catch(e => setLoadErr(e?.status === 410
                ? tx("חנות כרטיסי המתנה סגורה כרגע — האתר של העסק בארכיון והיא תיפתח שוב ברגע שהעסק יחדש את המנוי.")
                : e?.detail === "העסק לא מוכר גיפט קארד כרגע" ? tx(e.detail) : tx("העסק לא נמצא")))
            .finally(() => setLoading(false));

        // Fire-and-forget page-view counter — doesn't affect the page either way
        fetch(`${API}/api/public/gift-cards/shop/${studioId}/view`, { method: "POST" }).catch(() => {});
    }, [studioId]);

    const resolvedLogo = info?.logo_url || (info?.logo_filename ? (info.logo_filename.startsWith("http") ? info.logo_filename : `${API}/uploads/${info.logo_filename}`) : null);

    const minIls = info ? (info.min_amount_cents || 100) / 100 : 1;
    const maxIls = info && info.max_amount_cents ? info.max_amount_cents / 100 : Infinity;
    const presets = ALL_PRESETS.filter(a => a >= minIls && a <= maxIls);
    const effectivePresets = presets.length > 0 ? presets : [minIls, ...(maxIls !== Infinity ? [maxIls] : [])];

    const effectiveAmount = amount ?? (parseFloat(customAmount) || 0);
    const amountOutOfRange = effectiveAmount > 0 && (effectiveAmount < minIls || (maxIls !== Infinity && effectiveAmount > maxIls));

    const submit = async () => {
        setSubmitErr(null);
        if (!effectiveAmount || effectiveAmount < 1) { setSubmitErr(tx("יש לבחור סכום")); return; }
        if (amountOutOfRange) {
            setSubmitErr(tx("הסכום חייב להיות בין ₪{0}{1}", { 0: minIls.toFixed(0), 1: maxIls !== Infinity ? tx(" ל-₪{0}", { 0: maxIls.toFixed(0) }) : "" }));
            return;
        }
        if (!recipientName.trim()) { setSubmitErr(tx("שם הנמען נדרש")); return; }
        if (!buyerName.trim() || !buyerPhone.trim()) { setSubmitErr(tx("שם וטלפון שלך נדרשים")); return; }

        setSubmitting(true);
        try {
            const res = await fetch(`${API}/api/public/gift-cards/order/${studioId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json", ...langHeader() },
                body: JSON.stringify({
                    amount_cents: Math.round(effectiveAmount * 100),
                    recipient_name: recipientName.trim(),
                    recipient_phone: recipientPhone.trim() || undefined,
                    personal_message: personalMessage.trim() || undefined,
                    buyer_name: buyerName.trim(),
                    buyer_email: buyerEmail.trim() || undefined,
                    buyer_phone: buyerPhone.trim(),
                    deliver_to: deliverTo,
                }),
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(errorText(data.detail, tx("שגיאה בשליחת ההזמנה")));
            }
            const data = await res.json();
            setOrderedAmountIls(data.amount_ils ?? effectiveAmount);
            setOrderedBonusIls(data.bonus_ils ?? 0);
        } catch (e: unknown) {
            setSubmitErr((e as Error).message || tx("שגיאה בשליחת ההזמנה"));
        } finally {
            setSubmitting(false);
        }
    };

    const shell = "min-h-dvh bg-canvas text-ink px-4 py-6 sm:px-6 sm:py-10";
    const panel = "rounded-dialog border border-line bg-surface shadow-raised p-4 sm:p-6";
    const pill = "min-h-11 rounded-control border px-3 py-2 text-sm font-bold transition-colors text-start";
    const active = "border-brand-text bg-brand-soft text-brand-text";
    const idle = "border-line bg-surface text-ink hover:border-brand-text";
    const button = "flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-brand px-4 py-3 text-base font-bold text-on-brand hover:bg-brand-hover disabled:opacity-50";
    const field = "w-full min-h-11 rounded-control border border-line bg-surface px-3 py-2.5 text-body text-ink placeholder:text-ink-subtle";
    const label = "block text-sm font-semibold text-ink mb-1.5";

    if (loading || loadErr || !info) {
        return <main className={shell + " grid place-items-center"}>
            <p role={loadErr ? "alert" : "status"} className={loadErr ? "text-danger" : "text-ink-muted"}>
                {loading ? tx("טוען...") : loadErr || tx("העסק לא נמצא")}
            </p>
        </main>;
    }

    if (orderedAmountIls !== null) {
        return (
            <main className={shell + " grid place-items-center"}>
                <section className={panel + " w-full max-w-lg text-center space-y-4"}>
                    <CheckCircle2 className="mx-auto size-12 text-success" aria-hidden />
                    <h1 className="text-display font-bold">{tx("ההזמנה נקלטה")}</h1>
                    <div className="rounded-card border border-brand/25 bg-brand-soft p-5">
                        <p className="text-sm text-brand-text">{tx("סכום לתשלום")}</p>
                        <p className="mt-1 text-3xl font-black text-ink" dir="ltr">₪{orderedAmountIls.toFixed(0)}</p>
                        {orderedBonusIls > 0 && <p className="mt-2 text-sm font-semibold text-brand-text">
                            {tx("כולל בונוס של ₪")}{orderedBonusIls.toFixed(0)}{tx(" — השובר יהיה בשווי ₪")}{(orderedAmountIls + orderedBonusIls).toFixed(0)}
                        </p>}
                    </div>
                    {info.bit_link ? <>
                        <p className="text-sm leading-relaxed text-ink-muted">{tx("נשאר רק לשלם ₪")}{orderedAmountIls.toFixed(0)} {tx("דרך ביט, ונשלח לך אישור עם קוד השובר לאחר אימות התשלום.")}</p>
                        <a href={info.bit_link} target="_blank" rel="noopener noreferrer" className={button}>
                            <CreditCard className="size-5" aria-hidden />{tx("שלם ₪")}{orderedAmountIls.toFixed(0)} {tx("דרך ביט")}
                        </a>
                    </> : <p className="text-sm text-ink-muted leading-relaxed">{tx("ניתן לתאם תשלום ישירות מול ")}{info.studio_name}</p>}
                    <p className="text-xs text-ink-muted">{tx("נוצר באמצעות מערכת BizControl")}</p>
                </section>
            </main>
        );
    }

    return (
        <main className={shell}>
            <div className="mx-auto max-w-5xl space-y-4 sm:space-y-6" data-gift-shop>
                <header className="flex items-center gap-3 sm:gap-4">
                    {resolvedLogo ? <img src={resolvedLogo} alt={info.studio_name} className="size-14 sm:size-16 shrink-0 rounded-card border border-line bg-surface object-contain p-1.5" />
                        : <span className="grid size-14 sm:size-16 shrink-0 place-items-center rounded-card bg-brand-soft text-brand-text"><Gift className="size-7" aria-hidden /></span>}
                    <div className="min-w-0 flex-1">
                        <p className="text-caption font-semibold text-brand-text">{info.studio_name}</p>
                        <h1 className="text-display font-bold">{tx("כרטיס מתנה")}</h1>
                        <p className="text-sm text-ink-muted">{tx("תן/י מתנה שתמיד מתאימה")}</p>
                    </div>
                </header>
                <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                    <section className={panel + " space-y-5"}>
                        <div className="rounded-dialog border border-brand/25 bg-brand-soft p-5 sm:p-6 overflow-hidden relative" data-gift-card-preview>
                            <div className="flex justify-between items-center gap-2">
                                <span className="text-sm font-bold text-brand-text">{tx("כרטיס מתנה")}</span>
                                {resolvedLogo ? <img src={resolvedLogo} alt={info.studio_name} className="h-12 max-w-24 rounded-control bg-surface object-contain p-1" data-gift-studio-logo /> : <Gift aria-hidden className="size-8 text-brand-text" />}
                            </div>
                            <p className="mt-3 text-4xl sm:text-5xl font-black tracking-tight text-brand-text" dir="ltr" data-gift-amount>₪{effectiveAmount.toLocaleString("he-IL")}</p>
                            <div className="mt-3 flex items-center gap-2 text-sm text-ink-muted">
                                <Heart className="size-4 shrink-0 text-brand-text" aria-hidden />
                                <span className="truncate">{recipientName.trim() || info.studio_name}</span>
                            </div>
                        </div>
                        <div>
                            <h2 className="font-bold text-heading mb-2">{tx("סכום הכרטיס")}</h2>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
                                {effectivePresets.map(a => <button key={a} type="button" aria-pressed={amount === a} onClick={() => { setAmount(a); setCustomAmount(""); }}
                                    className={pill + " text-center " + (amount === a ? active : idle)}>₪{a.toFixed(0)}</button>)}
                            </div>
                            <label className="sr-only" htmlFor="gift-custom-amount">{tx("סכום אחר")}</label>
                            <input id="gift-custom-amount" value={customAmount} onChange={e => { setCustomAmount(e.target.value); setAmount(null); }}
                                type="number" min={minIls} max={maxIls !== Infinity ? maxIls : undefined} placeholder={tx("סכום אחר")}
                                className={field + " mt-3"} dir="ltr" />
                            <p className={"mt-2 text-xs " + (amountOutOfRange ? "text-danger" : "text-ink-muted")}>
                                {tx("טווח: ₪")}{minIls.toFixed(0)}{maxIls !== Infinity ? " – ₪"+maxIls.toFixed(0) : tx(" ומעלה")}
                            </p>
                        </div>
                    </section>
                    <form className={panel + " space-y-4"} onSubmit={e => { e.preventDefault(); void submit(); }}>
                        <div className="space-y-3">
                            <h2 className="text-heading font-bold">{tx("פרטי הנמען")}</h2>
                            <div>
                                <label className={label} htmlFor="gift-recipient">{tx("שם הנמען — למי המתנה? *")}</label>
                                <input id="gift-recipient" value={recipientName} onChange={e => setRecipientName(e.target.value)} placeholder={tx("למי המתנה?")} className={field} />
                            </div>
                            <div>
                                <label className={label} htmlFor="gift-recipient-phone">{tx("טלפון הנמען/ת (אופציונלי)")}</label>
                                <input id="gift-recipient-phone" value={recipientPhone} onChange={e => setRecipientPhone(e.target.value)} type="tel" placeholder="050..." className={field} dir="ltr" />
                            </div>
                            <div>
                                <label className={label} htmlFor="gift-message">{tx("ברכה אישית (אופציונלי)")}</label>
                                <textarea id="gift-message" value={personalMessage} onChange={e => setPersonalMessage(e.target.value)} rows={2} placeholder={tx("כתוב/י כמה מילים...")} className={field+" resize-y"} />
                            </div>
                        </div>
                        <div className="border-t border-line pt-4 space-y-3">
                            <h2 className="text-heading font-bold">{tx("הפרטים שלך")}</h2>
                            <div>
                                <label className={label} htmlFor="gift-buyer">{tx("שם מלא שלך *")}</label>
                                <input id="gift-buyer" value={buyerName} onChange={e => setBuyerName(e.target.value)} placeholder={tx("השם שלך")} className={field} />
                            </div>
                            <div>
                                <label className={label} htmlFor="gift-buyer-phone">{tx("טלפון שלך *")}</label>
                                <input id="gift-buyer-phone" value={buyerPhone} onChange={e => setBuyerPhone(e.target.value)} type="tel" placeholder="050..." className={field} dir="ltr" />
                            </div>
                            <div>
                                <label className={label} htmlFor="gift-buyer-email">{tx("אימייל שלך (לקבלת אישור)")}</label>
                                <input id="gift-buyer-email" value={buyerEmail} onChange={e => setBuyerEmail(e.target.value)} type="email" placeholder="email@..." className={field} dir="ltr" />
                            </div>
                            <div>
                                <p className={label}>{tx("למי לשלוח את השובר?")}</p>
                                <div className="grid grid-cols-2 gap-2">
                                    <button type="button" aria-pressed={deliverTo === "buyer"} onClick={() => setDeliverTo("buyer")} className={pill + " " + (deliverTo === "buyer" ? active : idle)}>{tx("אליי (אעביר בעצמי)")}</button>
                                    <button type="button" aria-pressed={deliverTo === "recipient"} onClick={() => setDeliverTo("recipient")} className={pill + " " + (deliverTo === "recipient" ? active : idle)}>{tx("ישירות לנמען/ת")}</button>
                                </div>
                            </div>
                        </div>
                        <div className="rounded-card border border-line bg-surface-muted p-3 flex items-center gap-2 text-sm text-ink-muted">
                            <CreditCard className="size-5 text-brand-text shrink-0" aria-hidden />
                            {info.bit_link ? tx("התשלום מתבצע באמצעות Bit") : tx("ניתן לתאם תשלום ישירות מול ")+info.studio_name}
                        </div>
                        {submitErr && <p role="alert" className="rounded-control bg-danger-soft text-danger px-3 py-2 text-sm">{submitErr}</p>}
                        <button type="submit" disabled={submitting || amountOutOfRange} className={button}>
                            {submitting ? tx("שולח...") : tx("המשך לתשלום — ₪{0}", { 0: effectiveAmount || 0 })}<ArrowLeft className="size-5 ltr:rotate-180" aria-hidden />
                        </button>
                        <p className="text-center text-xs text-ink-muted">{tx("נוצר באמצעות מערכת BizControl")}</p>
                    </form>
                </div>
            </div>
        </main>
    );
}
