"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { intl, tx } from "@/lib/i18n";
import { box, CheckList, input, numberName, PartProps, Pill, primary, Provider, second, WaNumber } from "./shared";
// "מספרים ועסקים": the numbers connected at Meta, their real state, and what each business sends through.

const PROVIDER: Record<Provider, { label: string; tone: "good" | "warn" | "bad" | "plain" }> = {
    meta: { label: tx("Meta — מספר של העסק"), tone: "good" },
    meta_platform: { label: tx("Meta — המספר של BizControl"), tone: "good" },
    green: { label: tx("Green API — מספר של העסק"), tone: "plain" },
    green_platform: { label: tx("Green API — המספר של BizControl"), tone: "plain" },
    none: { label: tx("בלי WhatsApp"), tone: "bad" },
};
const QUALITY: Record<string, string> = { GREEN: tx("גבוהה"), YELLOW: tx("בינונית"), RED: tx("נמוכה"), UNKNOWN: tx("עוד לא נקבעה") };

function NumberCard({ n, act, busy }: { n: WaNumber } & Omit<PartProps, "data">) {
    const [pin, setPin] = useState("");
    const s = n.state;
    const missing = n.checks.some(c => !c.ok);
    const toggle = () => {
        if (n.active && !confirm(tx("להפסיק לשלוח דרך המספר הזה? ההודעות יחזרו לצאת דרך Green API."))) return;
        void act(`on:${n.id}`, `/numbers/${n.id}/active`, "PUT", { on: !n.active });
    };
    const facts: [string, string | null | undefined][] = [
        [tx("שם מוצג"), s.verified_name], [tx("מצב ב-Meta"), s.status], [tx("איכות"), s.quality_rating && (QUALITY[s.quality_rating] ?? s.quality_rating)],
        [tx("מגבלה יומית"), s.limit], [tx("אישור השם"), s.name_status], [tx("אימות העסק"), s.verification], [tx("בדיקת החשבון"), s.review],
    ];
    return (
        <article className={`${box} space-y-4`}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                    <h3 className="font-bold text-slate-900">{numberName(n)}</h3>
                    <div dir="ltr" className="text-sm text-slate-500 rtl:text-right">{s.display_phone_number ?? n.phone_number_id}</div>
                </div>
                <Pill tone={n.active ? "good" : "plain"}>{n.active ? tx("שולח דרך Meta") : tx("מחובר, עוד לא שולח")}</Pill>
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                {facts.filter(f => f[1]).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-slate-500">{k}</dt><dd className="font-semibold text-slate-800 break-words">{v}</dd></div>)}
            </dl>
            {n.last_error && <p className="text-sm text-rose-700 bg-rose-50 rounded-xl px-3 py-2">{tx(n.last_error)}</p>}
            <CheckList checks={n.checks} />
            {s.status !== "CONNECTED" && (
                <div className="flex items-end gap-2 flex-wrap">
                    <label className="text-sm font-semibold text-slate-700">{tx("הפעלת המספר ב-Meta: קוד PIN בן 6 ספרות")}
                        <input inputMode="numeric" maxLength={6} dir="ltr" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ""))} className={`${input} mt-1 font-normal`} />
                    </label>
                    <button type="button" className={second} disabled={pin.length !== 6 || busy === `pin:${n.id}`} onClick={async () => { if (await act(`pin:${n.id}`, `/numbers/${n.id}/register`, "POST", { pin })) setPin(""); }}>{tx("הפעלה ב-Meta")}</button>
                </div>
            )}
            <div className="flex items-center gap-2 flex-wrap">
                <button type="button" onClick={toggle} disabled={busy === `on:${n.id}` || (!n.active && missing)} className={n.active ? second : primary}>{n.active ? tx("להחזיר ל-Green API") : tx("להתחיל לשלוח דרך Meta")}</button>
                <button type="button" onClick={() => act(`re:${n.id}`, `/numbers/${n.id}/refresh`, "POST")} disabled={busy === `re:${n.id}`} className={`${second} inline-flex items-center gap-1.5`}><RefreshCw className="h-4 w-4" aria-hidden />{tx("בדיקה מול Meta")}</button>
                {!n.active && <button type="button" disabled={busy === `del:${n.id}`} className="px-3 py-2 text-sm font-bold text-rose-700 hover:underline"
                    onClick={() => { if (confirm(tx("להסיר את המספר מהמערכת? ב-Meta הוא יישאר."))) void act(`del:${n.id}`, `/numbers/${n.id}`, "DELETE"); }}>{tx("הסרה")}</button>}
                {n.checked_at && <span className="text-xs text-slate-500">{tx("נבדק: {0}", { 0: new Date(n.checked_at).toLocaleString(intl()) })}</span>}
            </div>
        </article>
    );
}

type Found = { waba_id: string; account: string | null; phone_number_id: string; phone: string | null; name: string | null };

export default function NumbersPart({ data, act, busy }: PartProps) {
    const empty = { studio_id: "", waba_id: "", phone_number_id: "", token: "" };
    const [form, setForm] = useState(empty);
    const [found, setFound] = useState<Found[] | null>(null);
    const find = async () => { const r = await act("find", "/find", "POST") as { numbers: Found[] } | null; if (r) setFound(r.numbers); };
    const taken = new Set(data.numbers.map(n => n.studio_id ?? "platform"));
    const field = (k: "waba_id" | "phone_number_id" | "token", label: string) => (
        <label className="block text-sm font-semibold text-slate-700">{label}
            <input dir="ltr" type={k === "token" ? "password" : "text"} autoComplete="off" value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value.trim() }))} className={`${input} mt-1 font-normal`} />
        </label>
    );
    const connect = async () => {
        const body = { ...form, studio_id: form.studio_id === "platform" ? null : form.studio_id, token: form.token || null };
        if (await act("connect", "/numbers", "POST", body)) setForm(empty);
    };
    return (
        <div className="space-y-5">
            {data.numbers.map(n => <NumberCard key={n.id} n={n} act={act} busy={busy} />)}
            <section className={`${box} space-y-4`}>
                <div>
                    <h2 className="font-bold text-slate-900">{tx("חיבור מספר")}</h2>
                    <p className="text-sm text-slate-500 mt-1">{tx("המספר נבדק מול Meta ונשמר כבוי. שום הודעה לא עוברת דרכו עד שמפעילים אותו.")}</p>
                </div>
                <button type="button" onClick={find} disabled={busy === "find" || !data.secrets.token || !data.secrets.app_secret} className={second}>{busy === "find" ? tx("מחפש ב-Meta...") : tx("למצוא את המספרים שלי ב-Meta")}</button>
                {found && (found.length === 0 ? <p className="text-sm text-slate-500">{tx("Meta לא החזירה מספרים. אפשר למלא את המזהים ידנית.")}</p> : (
                    <div className="space-y-2">
                        <p className="text-sm text-slate-500">{tx("לוחצים על המספר הנכון, והמזהים מתמלאים לבד.")}</p>
                        {found.map(f => (
                            <button key={f.phone_number_id} type="button" aria-pressed={form.phone_number_id === f.phone_number_id}
                                onClick={() => setForm(v => ({ ...v, waba_id: f.waba_id, phone_number_id: f.phone_number_id }))}
                                className={`block w-full text-start rounded-xl border px-3 py-2 text-sm ${form.phone_number_id === f.phone_number_id ? "border-slate-900 bg-slate-50" : "border-slate-200 hover:bg-slate-50"}`}>
                                <span dir="ltr" className="font-bold text-slate-900">{f.phone ?? f.phone_number_id}</span>
                                <span className="block text-xs text-slate-500 break-words">{[f.name, f.account].filter(Boolean).join(" · ")}</span>
                            </button>
                        ))}
                    </div>
                ))}
                <div className="grid sm:grid-cols-2 gap-4">
                    <label className="block text-sm font-semibold text-slate-700">{tx("של מי המספר")}
                        <select value={form.studio_id} onChange={e => setForm(f => ({ ...f, studio_id: e.target.value }))} className={`${input} mt-1 font-normal`}>
                            <option value="">{tx("בחירה")}</option>
                            {!taken.has("platform") && <option value="platform">{tx("BizControl — קודי אימות והודעות החברה")}</option>}
                            {data.businesses.filter(b => !taken.has(b.id)).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                    </label>
                    {field("waba_id", tx("מזהה חשבון WhatsApp (WABA ID)"))}
                    {field("phone_number_id", tx("מזהה המספר (Phone Number ID)"))}
                    {field("token", tx("מפתח נפרד לעסק (רק אם הוא לא תחת המפתח הראשי)"))}
                </div>
                <button type="button" onClick={connect} disabled={busy === "connect" || !form.studio_id || !form.waba_id || !form.phone_number_id} className={primary}>{busy === "connect" ? tx("בודק מול Meta...") : tx("בדיקה וחיבור")}</button>
            </section>
            <section className={`${box} space-y-3`}>
                <h2 className="font-bold text-slate-900">{tx("דרך מה כל עסק שולח")}</h2>
                <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input type="checkbox" className="mt-1" checked={data.platform_serves} disabled={busy === "serves"} onChange={e => act("serves", "/options", "PUT", { platform_serves: e.target.checked })} />
                    <span>{tx("כל העסקים שולחים מהחשבון המאומת שלי ב-Meta (חוץ ממי שיש לו מספר משלו)")}
                        <span className="block text-xs text-slate-500">{tx("להפעיל רק אחרי ש-Meta אישרה שליחה בשם כמה עסקים ממספר אחד. בלי אישור המספר עלול להיחסם.")}</span></span>
                </label>
                <div className="overflow-x-auto"><table className="w-full text-sm">
                    <thead><tr className="text-slate-500 border-b border-slate-100">{[tx("עסק"), tx("ספק"), tx("הודעות ב-30 יום")].map(h => <th key={h} className="text-start font-semibold py-2 pe-4">{h}</th>)}</tr></thead>
                    <tbody>{data.businesses.map(b => <tr key={b.id} className="border-b border-slate-50 last:border-0"><td className="py-2 pe-4 font-semibold text-slate-800">{b.name}</td><td className="py-2 pe-4"><Pill tone={PROVIDER[b.provider].tone}>{PROVIDER[b.provider].label}</Pill></td><td className="py-2 tabular-nums text-slate-600">{b.sent_30d}</td></tr>)}</tbody>
                </table></div>
            </section>
        </div>
    );
}
