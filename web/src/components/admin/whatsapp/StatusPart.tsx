"use client";

import { useState } from "react";
import { intl, tx } from "@/lib/i18n";
import { box, CheckList, input, PartProps, primary, second } from "./shared";
// "מצב": what is proven and what is missing before Green API may be turned off, and Meta's keys.

const KEYS = [
    { name: "token", label: tx("מפתח גישה קבוע (System User Token)") },
    { name: "app_secret", label: tx("סוד האפליקציה (App Secret)") },
    { name: "verify_token", label: tx("מילת אימות לכתובת הדיווח (Verify Token)") },
] as const;

export default function StatusPart({ data, act, busy }: PartProps) {
    const [keys, setKeys] = useState<Record<string, string>>({});
    const done = data.readiness.filter(c => c.ok).length;
    const ready = done === data.readiness.length;
    const save = async () => { if (await act("secrets", "/secrets", "PUT", keys)) setKeys({}); };
    const green = () => {
        if (!data.green_off && !confirm(tx("לכבות את Green API? מעכשיו כל הודעות ה-WhatsApp יצאו רק דרך Meta. הפרטים נשמרים ואפשר להחזיר בכל רגע."))) return;
        void act("green", "/green", "PUT", { off: !data.green_off });
    };
    return (
        <div className="grid lg:grid-cols-2 gap-5 items-start">
            <section className={`${box} space-y-4`}>
                <div>
                    <h2 className="font-bold text-slate-900">{tx("המעבר מ-Green API")}</h2>
                    <p className="text-sm text-slate-500 mt-1">
                        {data.green_off ? tx("Green API כבוי. כל הודעות ה-WhatsApp יוצאות דרך Meta.")
                            : tx("הוכחו {0} מתוך {1}. הבדיקה היא לפי הודעות אמיתיות שהגיעו לטלפון ב-14 הימים האחרונים.", { 0: done, 1: data.readiness.length })}
                    </p>
                </div>
                <CheckList checks={data.readiness} />
                <button type="button" onClick={green} disabled={busy === "green" || (!data.green_off && !ready)} className={data.green_off ? second : primary}>
                    {data.green_off ? tx("להחזיר את Green API") : tx("לכבות את Green API")}
                </button>
                {data.green_off && <p className="text-xs text-slate-500">{tx("קוד אימות ש-Meta דחתה עדיין ינסה לצאת דרך Green API, כדי שאף אחד לא יינעל בחוץ.")}</p>}
            </section>

            <section className={`${box} space-y-4`}>
                <h2 className="font-bold text-slate-900">{tx("החיבור ל-Meta")}</h2>
                {KEYS.map(k => (
                    <label key={k.name} className="block text-sm font-semibold text-slate-700">
                        {k.label}
                        <input type="password" autoComplete="new-password" dir="ltr" value={keys[k.name] ?? ""} onChange={e => setKeys(v => ({ ...v, [k.name]: e.target.value }))}
                            placeholder={data.secrets[k.name] ? tx("שמור. להקליד רק כדי להחליף") : tx("חסר")} className={`${input} mt-1 font-normal`} />
                    </label>
                ))}
                <button type="button" onClick={save} disabled={busy === "secrets" || !Object.values(keys).some(v => v.trim())} className={primary}>{tx("שמירה")}</button>
                <div className="text-sm border-t border-slate-100 pt-4">
                    <button type="button" onClick={() => act("webhook", "/webhook", "POST")} disabled={busy === "webhook" || !data.secrets.token || !data.secrets.app_secret} className={data.webhook_connected ? second : primary}>
                        {busy === "webhook" ? tx("מחבר...") : data.webhook_connected ? tx("לחבר שוב את דיווחי המסירה") : tx("לחבר את דיווחי המסירה")}
                    </button>
                    <p className="text-xs text-slate-500 mt-2 mb-4">{data.webhook_connected ? tx("דיווחי המסירה מחוברים.") : tx("המערכת מחברת אותם ב-Meta לבד, אחרי ששומרים את המפתחות.")}</p>
                    <div className="font-semibold text-slate-700">{tx("כתובת הדיווח להדבקה ב-Meta (Webhook)")}</div>
                    <code dir="ltr" className="block mt-1 text-xs bg-slate-50 rounded-lg px-3 py-2 break-all select-all">{data.webhook_url}</code>
                    <p className="text-xs text-slate-500 mt-2">{tx("ב-Meta יש לסמן את השדות:")} <span dir="ltr">messages, message_template_status_update, template_category_update</span></p>
                    <p className="text-xs text-slate-500 mt-1">
                        {data.webhook_at ? tx("הדיווח האחרון מ-Meta: {0}", { 0: new Date(data.webhook_at).toLocaleString(intl()) }) : tx("עוד לא הגיע דיווח מ-Meta.")}
                    </p>
                </div>
            </section>
        </div>
    );
}
