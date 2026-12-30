"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { tx } from "@/lib/i18n";
import { Act, Overview } from "@/components/admin/whatsapp/shared";
import StatusPart from "@/components/admin/whatsapp/StatusPart";
import NumbersPart from "@/components/admin/whatsapp/NumbersPart";
import TemplatesPart from "@/components/admin/whatsapp/TemplatesPart";
import DeliveryPart from "@/components/admin/whatsapp/DeliveryPart";
// The superadmin's WhatsApp center — Meta's official WhatsApp beside Green API: the real state, a number for each
// business, which provider sends, what was delivered, a test (app/api/whatsapp_center_routes.py).

const TABS = [
    { key: "status", label: tx("מצב"), Part: StatusPart }, { key: "numbers", label: tx("מספרים ועסקים"), Part: NumbersPart },
    { key: "templates", label: tx("תבניות"), Part: TemplatesPart }, { key: "delivery", label: tx("בדיקה ומסירה"), Part: DeliveryPart },
];

export default function AdminWhatsAppPage() {
    const [data, setData] = useState<Overview | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [tab, setTab] = useState("status");
    const load = useCallback(() => apiFetch<Overview>("/api/admin/whatsapp").then(setData)
        .catch(e => setErr(e instanceof Error ? e.message : tx("הטעינה נכשלה"))), []);
    useEffect(() => { void load(); }, [load]);
    const act: Act = async (key, path, method, body) => {
        setBusy(key); setErr(null);
        try {
            const r = await apiFetch<unknown>(`/api/admin/whatsapp${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
            await load();
            return r ?? {};
        } catch (e) {
            setErr(e instanceof Error ? e.message : tx("הפעולה נכשלה"));
            return null;
        } finally { setBusy(null); }
    };
    const Part = TABS.find(t => t.key === tab)!.Part;
    return (
        <div className="max-w-6xl mx-auto py-8 px-4 space-y-5">
            <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900"><ArrowRight className="ltr:-scale-x-100 h-4 w-4" aria-hidden /> {tx("חזרה לאדמין")}</Link>
            <div>
                <h1 className="text-2xl font-black text-slate-900">{tx("מרכז WhatsApp")}</h1>
                <p className="text-slate-500 text-sm mt-1">{tx("ה-WhatsApp הרשמי של Meta לצד Green API. כל מספר עובר ל-Meta רק כשמפעילים אותו כאן.")}</p>
            </div>
            <div className="flex gap-1 border-b border-slate-200 overflow-x-auto" role="tablist">
                {TABS.map(t => <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); setErr(null); }}
                    className={`px-4 py-2.5 text-sm font-bold whitespace-nowrap border-b-2 ${tab === t.key ? "border-slate-900 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{t.label}</button>)}
            </div>
            {data?.stopped && <p className="text-sm text-amber-800 bg-amber-50 rounded-xl px-4 py-3">{tx("שליחת WhatsApp עצורה כרגע במתג החירום. קודי אימות ממשיכים לצאת.")}</p>}
            {err && <p role="alert" className="text-sm text-rose-700 bg-rose-50 rounded-xl px-4 py-3">{err}</p>}
            {data ? <Part data={data} act={act} busy={busy} /> : !err && <p className="text-center text-slate-500 py-12">{tx("טוען...")}</p>}
        </div>
    );
}
