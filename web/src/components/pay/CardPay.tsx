"use client";

// Paying by card on our own payment page — PayMe behind it (app/services/card_pay.py; the owner, 2026-12-13: "the page
// in our design, our logo — PayMe behind it, not seen"). The card number, expiry and CVV are PayMe's secure boxes
// (Hosted Fields, cdn.payme.io) inside our own frames, so the card never reaches our server: PayMe gives the page a
// one-time token, and our server charges it. When the bank asks the client to confirm (3D Secure) the page goes to the
// bank and comes back with ?card=<id> — this component then checks the payment with the server until it's settled.
// The amount and the installments come from the business; the page only shows them.
import { useEffect, useId, useRef, useState } from "react";
import { CreditCard, Lock, LoaderCircle } from "lucide-react";
import { tx, langHeader, currentLocale } from "@/lib/i18n";

const API = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
const SDK = "https://cdn.payme.io/hf/v1/hostedfields.js";

export type CardSetup = { public_key: string; test_mode: boolean; installments: number;
                          payer: { full_name: string; phone?: string; email?: string };     // from the client card
                          bit?: boolean };      // PayMe's Bit is on for the business (one payment only)

/* eslint-disable @typescript-eslint/no-explicit-any */
let sdk: Promise<any> | null = null;
function loadSdk(): Promise<any> {
    const w = window as any;
    if (w.PayMe) return Promise.resolve(w.PayMe);
    if (!sdk) {
        sdk = new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = SDK;
            s.async = true;
            s.onload = () => (w.PayMe ? resolve(w.PayMe) : reject(new Error("PayMe")));
            s.onerror = () => { sdk = null; reject(new Error("PayMe")); };
            document.head.appendChild(s);
        });
    }
    return sdk;
}

const ils = (c: number) => `₪${(c / 100).toLocaleString("he-IL", { maximumFractionDigits: 2 })}`;
const FIELD_STYLE = {
    base: { color: "#0f172a", "font-size": "16px", "::placeholder": { color: "#94a3b8" } },
    invalid: { color: "#e11d48" },
    valid: { color: "#0f172a" },
};

type Phase = "loading" | "form" | "paying" | "checking" | "slow" | "unavailable";

export default function CardPay({ kind, id, card, amountCents, label, returning, onPaid, embedded = false }: {
    kind: "deposit" | "request"; id: string; card: CardSetup; amountCents: number; label: string;
    returning?: string | null;            // the charge the bank's page came back with (?card=)
    onPaid: () => void;
    embedded?: boolean;                   // on the till's own screen: the bank's page opens in a new tab, Bit is a QR
}) {
    const [phase, setPhase] = useState<Phase>(returning ? "checking" : "loading");
    const bitOk = !!card.bit && card.installments <= 1;
    const [mode, setMode] = useState<"card" | "bit">("card");
    const [round, setRound] = useState(0);                 // a new set of card boxes (a token is used once)
    const [error, setError] = useState<string | null>(null);
    const [name, setName] = useState(card.payer.full_name || "");
    // the client's phone and e-mail come from the client card (the owner, 2026-12-13: "the phone is saved — why type it
    // again; no e-mail in the payment"). PayMe insists on an e-mail: without one on the card, a stand-in is sent (PayMe
    // sends it nothing). The phone is asked only when the card has none.
    const savedPhone = (card.payer.phone || "").replace(/[^\d+]/g, "");
    const askPhone = savedPhone.replace("+", "").length < 9;
    const [phone, setPhone] = useState("");
    const [socialId, setSocialId] = useState("");
    const [needId, setNeedId] = useState(false);           // shown only when the card asked for the holder's ID
    const instance = useRef<any>(null);
    const uid = `pm${useId().replace(/[^a-zA-Z0-9]/g, "")}`;          // the boxes' containers (a CSS id)
    const lang = currentLocale() === "en" ? "en" : "he";

    // the card boxes — mounted again after each try (PayMe's instance gives one token)
    useEffect(() => {
        if (mode === "bit" || phase === "checking" || phase === "slow" || phase === "unavailable") return;
        let alive = true;
        (async () => {
            try {
                const PayMe = await loadSdk();
                const inst = await PayMe.create(card.public_key, { testMode: card.test_mode, language: lang, tokenIsPermanent: false });
                if (!alive) { inst.teardown?.(); return; }
                const fields = inst.hostedFields();
                const make = (field: string, placeholder: string, required: string, invalid: string) =>
                    fields.create(field, { placeholder, styles: FIELD_STYLE, messages: { required, invalid } });
                await make(PayMe.fields.NUMBER, tx("מספר הכרטיס"), tx("חסר מספר כרטיס"), tx("מספר הכרטיס שגוי")).mount(`#${uid}-n${round}`);
                await make(PayMe.fields.EXPIRATION, "MM/YY", tx("חסר תוקף"), tx("תוקף שגוי")).mount(`#${uid}-e${round}`);
                await make(PayMe.fields.CVC, "CVV", tx("חסר CVV"), tx("CVV שגוי")).mount(`#${uid}-c${round}`);
                instance.current = inst;
                setPhase(p => (p === "loading" ? "form" : p));
            } catch {
                if (alive) setPhase("unavailable");
            }
        })();
        return () => { alive = false; instance.current?.teardown?.(); instance.current = null; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [round, card.public_key, mode]);

    const again = (message: string) => {
        setError(message);
        setPhase("loading");
        setRound(r => r + 1);
        if (typeof window !== "undefined" && window.location.search.includes("card=")) {
            window.history.replaceState(null, "", window.location.pathname);
        }
    };

    // after the bank's page, or while the server is still checking: ask until it's settled (the phase is "checking")
    const watch = async (charge: string) => {
        for (let i = 0; i < 48; i++) {
            try {
                const r = await fetch(`${API}/api/public/card/${charge}`, { headers: langHeader() });
                const d = await r.json();
                if (d.status === "paid") { onPaid(); return; }
                if (d.status === "failed") { again(d.message || tx("התשלום לא עבר — נסו שוב או כרטיס אחר")); return; }
            } catch { /* the network — ask again */ }
            await new Promise(res => setTimeout(res, 2500));
        }
        setPhase("slow");                                  // never ask to pay again while it may have gone through
    };

    useEffect(() => {
        if (!returning) return;
        const t = setTimeout(() => void watch(returning), 0);      // once, even when React runs the effect twice
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [returning]);

    const pay = async () => {
        setError(null);
        const [first, ...rest] = name.trim().split(/\s+/);
        const digits = askPhone ? phone.replace(/[^\d+]/g, "") : savedPhone;
        if (!first) return setError(tx("נא למלא את שם בעל הכרטיס"));
        if (digits.replace("+", "").length < 9) return setError(tx("מספר הטלפון לא תקין"));
        const email = (card.payer.email || "").trim() || `c${digits.replace("+", "")}@noemail.biz-control.com`;
        const inst = instance.current;
        if (!inst) return;
        setPhase("paying");
        let token: string;
        try {
            const res = await inst.tokenize({
                payerFirstName: first, payerLastName: rest.join(" ") || first, payerEmail: email, payerPhone: digits,
                ...(socialId.trim() ? { payerSocialId: socialId.trim() } : {}),
                total: { label: label.slice(0, 120) || tx("תשלום"), amount: { currency: "ILS", value: (amountCents / 100).toFixed(2) } },
            });
            token = res.token;
        } catch (f: any) {
            const text = Object.values(f?.errors ?? {})[0] as string | undefined ?? f?.message ?? tx("פרטי הכרטיס לא תקינים");
            if (f?.commStatus === 400 && !f?.errors) return again(text);       // the boxes are spent — new ones
            setError(text);
            setPhase("form");
            return;
        }
        let meta: string | null = null;
        try { meta = (await (window as any).PayMe.clientData(card.test_mode))?.hash ?? null; } catch { /* no 3D Secure data */ }
        try {
            const r = await fetch(`${API}/api/public/card/pay`, {
                method: "POST", headers: { "Content-Type": "application/json", ...langHeader() },
                body: JSON.stringify({ kind, id, token, meta }),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) return again(d?.detail || tx("התשלום לא עבר — נסו שוב או כרטיס אחר"));
            if (d.status === "paid") return onPaid();
            if (d.status === "redirect" && d.url) {
                // the bank asks the client to confirm (3D Secure). On the till: in a new tab, the till keeps waiting
                if (embedded && window.open(d.url, "_blank", "noopener")) { setPhase("checking"); return watch(d.charge); }
                (window.top ?? window).location.href = d.url;
                return;
            }
            if (d.status === "failed") {
                if (d.code === "21007" || d.code === "21008") setNeedId(true);      // this card wants the holder's ID
                return again(d.message || tx("התשלום לא עבר — נסו שוב או כרטיס אחר"));
            }
            setPhase("checking");                          // sent — the answer is on its way
            return watch(d.charge);
        } catch {
            return setPhase("slow");                        // it may have gone through — don't pay twice
        }
    };

    if (phase === "unavailable" && !bitOk) return null;     // PayMe's boxes didn't load — the other ways stay
    if (phase === "checking" || phase === "slow") return (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center space-y-2" role="status" aria-live="polite">
            {phase === "checking"
                ? <LoaderCircle className="w-8 h-8 mx-auto animate-spin text-slate-500" aria-hidden />
                : <Lock className="w-8 h-8 mx-auto text-slate-500" aria-hidden />}
            <p className="font-bold text-slate-800">{phase === "checking" ? tx("בודקים את התשלום מול חברת האשראי…") : tx("עוד לא קיבלנו אישור מחברת האשראי")}</p>
            {phase === "slow" && <p className="text-sm text-slate-600">{tx("אל תשלמו שוב. רעננו את הדף בעוד דקה כדי לראות אם התשלום עבר.")}</p>}
        </div>
    );

    const busy = phase === "paying" || phase === "loading";
    const input = "w-full h-12 rounded-xl border border-slate-200 bg-slate-50 px-4 text-[16px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-900 focus:bg-white transition-colors";
    const box = "h-12 rounded-xl border border-slate-200 bg-slate-50 px-3 overflow-hidden [&_iframe]:w-full [&_iframe]:h-full";

    return (
        <section aria-labelledby={`${uid}-title`} className="rounded-2xl border border-slate-200 bg-white p-5 text-start space-y-4">
            <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-slate-700" aria-hidden />
                <h3 id={`${uid}-title`} className="flex-1 text-lg font-black text-slate-900">{bitOk ? tx("תשלום באשראי או בביט") : tx("תשלום באשראי")}</h3>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <Lock className="w-3.5 h-3.5" aria-hidden />{tx("מאובטח")}
                </span>
            </div>
            {bitOk && (
                <div role="tablist" aria-label={tx("אמצעי תשלום")} className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                    {(["card", "bit"] as const).map(m => (
                        <button key={m} type="button" role="tab" aria-selected={(phase === "unavailable" ? "bit" : mode) === m}
                            onClick={() => { setMode(m); setError(null); if (m === "card") { setPhase("loading"); setRound(r => r + 1); } }}
                            className={`min-h-10 rounded-lg text-sm font-bold transition-colors ${(phase === "unavailable" ? "bit" : mode) === m ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>
                            {m === "card" ? tx("כרטיס אשראי") : tx("ביט")}
                        </button>
                    ))}
                </div>
            )}
            {bitOk && (mode === "bit" || phase === "unavailable")
                ? <BitPay kind={kind} id={id} amountCents={amountCents} embedded={embedded} onPaid={onPaid} />
                : <>
            {card.installments > 1 && (
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
                    {tx("{0} תשלומים של כ-{1}", { 0: card.installments, 1: ils(Math.round(amountCents / card.installments)) })}
                </p>
            )}

            <div className="grid gap-3">
                <label className="grid gap-1.5">
                    <span className="text-sm font-bold text-slate-700">{tx("שם בעל הכרטיס")}</span>
                    <input className={input} value={name} onChange={e => setName(e.target.value)} autoComplete="cc-name" />
                </label>
                {askPhone && (
                    <label className="grid gap-1.5">
                        <span className="text-sm font-bold text-slate-700">{tx("טלפון")}</span>
                        <input className={input} value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" dir="ltr" />
                    </label>
                )}

                {/* PayMe's secure boxes — a new set after every try */}
                <div key={round} className="grid gap-3">
                    <div className="grid gap-1.5">
                        <span className="text-sm font-bold text-slate-700">{tx("מספר כרטיס")}</span>
                        <div id={`${uid}-n${round}`} className={box} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="grid gap-1.5">
                            <span className="text-sm font-bold text-slate-700">{tx("תוקף")}</span>
                            <div id={`${uid}-e${round}`} className={box} />
                        </div>
                        <div className="grid gap-1.5">
                            <span className="text-sm font-bold text-slate-700">CVV</span>
                            <div id={`${uid}-c${round}`} className={box} />
                        </div>
                    </div>
                </div>

                {needId && (
                    <label className="grid gap-1.5">
                        <span className="text-sm font-bold text-slate-700">{tx("תעודת זהות של בעל הכרטיס")}</span>
                        <input className={input} value={socialId} onChange={e => setSocialId(e.target.value.replace(/\D/g, "").slice(0, 9))} inputMode="numeric" dir="ltr" autoFocus />
                    </label>
                )}
            </div>

            {error && <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700">{error}</p>}

            <button type="button" onClick={pay} disabled={busy}
                className="w-full min-h-14 rounded-2xl bg-slate-900 text-white text-lg font-black shadow-lg shadow-slate-900/20 inline-flex items-center justify-center gap-2 hover:bg-slate-800 disabled:opacity-60 transition-colors">
                {phase === "paying" && <LoaderCircle className="w-5 h-5 animate-spin" aria-hidden />}
                {phase === "loading" ? tx("טוען…") : phase === "paying" ? tx("מבצע תשלום…") : tx("לתשלום {0}", { 0: ils(amountCents) })}
            </button>
            <p className="text-[11px] text-slate-400 leading-relaxed text-center">
                {tx("פרטי הכרטיס עוברים ישירות לחברת הסליקה בחיבור מוצפן ולא נשמרים אצלנו.")}
            </p>
                </>}
        </section>
    );
}


// Bit through PayMe: PayMe's page — on a computer (and always on the till) a QR the client scans with the Bit app, here
// in a frame; on a phone the page itself goes to PayMe, which opens the Bit app and comes back with ?card=<id>.
function BitPay({ kind, id, amountCents, embedded, onPaid }: {
    kind: "deposit" | "request"; id: string; amountCents: number; embedded: boolean; onPaid: () => void;
}) {
    const [url, setUrl] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const mounted = useRef(true);
    const run = useRef(0);                 // a new try (or "back") stops the previous one's waiting
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

    const start = async () => {
        const mine = ++run.current;
        setError(null);
        setBusy(true);
        try {
            const r = await fetch(`${API}/api/public/card/bit`, {
                method: "POST", headers: { "Content-Type": "application/json", ...langHeader() },
                body: JSON.stringify({ kind, id, come_back: !embedded }),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || d.status === "failed" || !d.url) {
                setError(d?.detail || d?.message || tx("התשלום לא עבר — נסו שוב או כרטיס אחר"));
                return;
            }
            if (!embedded && window.matchMedia("(max-width: 767px)").matches) { window.location.href = d.url; return; }
            setUrl(d.url);
            for (let i = 0; i < 120; i++) {                         // about six minutes — Bit's own time is shorter
                await new Promise(res => setTimeout(res, 3000));
                if (!mounted.current || run.current !== mine) return;
                try {
                    const s = await (await fetch(`${API}/api/public/card/${d.charge}`, { headers: langHeader() })).json();
                    if (s.status === "paid") { onPaid(); return; }
                    if (s.status === "failed") { setUrl(null); setError(s.message || tx("התשלום לא עבר — נסו שוב או כרטיס אחר")); return; }
                } catch { /* the network — ask again */ }
            }
        } catch {
            setError(tx("לא הצלחנו להגיע לחברת האשראי — נסו שוב בעוד רגע"));
        } finally {
            setBusy(false);
        }
    };

    if (url) return (
        <div className="space-y-3">
            <p className="text-sm font-bold text-slate-700 text-center">{tx("סרקו את הברקוד באפליקציית ביט בטלפון")}</p>
            <iframe src={url} title={tx("תשלום בביט")} className="w-full h-[560px] rounded-xl border border-slate-200 bg-white" />
            <p className="flex items-center justify-center gap-2 text-xs text-slate-500" role="status" aria-live="polite">
                <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden />{tx("ממתינים לתשלום בביט…")}
            </p>
            <button type="button" onClick={() => { run.current++; setUrl(null); }}
                className="w-full min-h-11 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                {tx("חזרה")}
            </button>
        </div>
    );
    return (
        <div className="space-y-3">
            <p className="text-sm text-slate-600 leading-relaxed">
                {embedded ? tx("הלקוח סורק ברקוד באפליקציית ביט ומאשר — התשלום נרשם לבד.")
                    : tx("תשלום מאובטח באפליקציית ביט — בטלפון היא תיפתח לבד, במחשב יוצג ברקוד לסריקה.")}
            </p>
            {error && <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700">{error}</p>}
            <button type="button" onClick={start} disabled={busy}
                className="w-full min-h-14 rounded-2xl bg-slate-900 text-white text-lg font-black shadow-lg shadow-slate-900/20 inline-flex items-center justify-center gap-2 hover:bg-slate-800 disabled:opacity-60 transition-colors">
                {busy && <LoaderCircle className="w-5 h-5 animate-spin" aria-hidden />}
                {tx("תשלום בביט {0}", { 0: ils(amountCents) })}
            </button>
        </div>
    );
}
