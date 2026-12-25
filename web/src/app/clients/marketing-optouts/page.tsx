"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import ClientsTabs from "@/components/ClientsTabs";
import { apiFetch } from "@/lib/api";

import { tx, intl } from "@/lib/i18n";
import { Bell } from "lucide-react";
type Reason = "link" | "whatsapp" | "owner" | "unknown" | "no_consent";
type Row = {
    client_id: string;
    full_name: string;
    phone: string | null;
    is_club_member: boolean;
    reason: Reason;
    opted_out_at: string | null;
};

const REASON: Record<Reason, { label: string; cls: string }> = {
    link: { label: tx("לחץ/ה על קישור ההסרה"), cls: "bg-danger-soft text-danger border-danger/25" },
    whatsapp: { label: tx("ענה/תה \"הסר\" בוואטסאפ"), cls: "bg-danger-soft text-danger border-danger/25" },
    unknown: { label: tx("הוסר/ה — לפני שהמערכת שמרה איך"), cls: "bg-surface-muted text-ink-muted border-line" },
    owner: { label: tx("כובה בכרטיס הלקוח"), cls: "bg-warning-soft text-warning border-warning/25" },
    no_consent: { label: tx("לא אישר/ה בהרשמה"), cls: "bg-surface-muted text-ink-muted border-line" },
};

const GROUPS: { id: string; label: string; reasons: Reason[] }[] = [
    { id: "asked", label: tx("ביקשו להסיר"), reasons: ["link", "whatsapp", "unknown"] },
    { id: "owner", label: tx("כובו בכרטיס הלקוח"), reasons: ["owner"] },
    { id: "no_consent", label: tx("לא אישרו בהרשמה"), reasons: ["no_consent"] },
    { id: "all", label: tx("הכל"), reasons: ["link", "whatsapp", "unknown", "owner", "no_consent"] },
];

export default function MarketingOptoutsPage() {
    const [rows, setRows] = useState<Row[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [group, setGroup] = useState("asked");
    const [search, setSearch] = useState("");

    useEffect(() => {
        apiFetch<Row[]>("/api/clients/marketing-optouts")
            .then(setRows)
            .catch((e: unknown) => setError((e as Error)?.message || tx("שגיאה בטעינה")));
    }, []);

    const shown = useMemo(() => {
        const reasons = GROUPS.find(g => g.id === group)!.reasons;
        const q = search.trim().toLowerCase();
        return (rows || []).filter(r => reasons.includes(r.reason) &&
            (!q || r.full_name.toLowerCase().includes(q) || (r.phone || "").includes(q)));
    }, [rows, group, search]);

    return (
        <RequireAuth>
            <AppShell title={tx("לקוחות")}>
                <div className="space-y-5 animate-page-in">
                    <ClientsTabs />

                    <div className="bg-white rounded-card border border-line shadow-raised overflow-hidden">
                        <div className="p-5 border-b border-line">
                            <h2 className="font-bold text-ink">{tx("לא מקבלים הודעות שיווקיות")}</h2>
                            <p className="text-sm text-ink-muted mt-1 leading-relaxed">
                                {tx("לקוחות שביקשו להסיר את עצמם (בקישור ההסרה או בתשובת \"הסר\" בוואטסאפ), שכיבית להם בכרטיס, או שלא אישרו בהרשמה. הם לא מקבלים תפוצות, הזמנות למועדון וקופוני יום הולדת — אבל אישורי תור, תזכורות וקבלות ממשיכים להגיע אליהם.")}
                            </p>
                            <p className="text-xs text-ink-subtle mt-2">{tx("לקוח שביקש לחזור לקבל הודעות: פותחים את כרטיס הלקוח ומדליקים את המתג \"הודעות שיווקיות\".")}</p>
                        </div>

                        <div className="p-4 border-b border-line flex flex-col sm:flex-row gap-3">
                            <input type="text" placeholder={tx("חיפוש לפי שם או טלפון...")} value={search} onChange={e => setSearch(e.target.value)}
                                className="flex-1 rounded-control border border-line px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-danger/25" />
                            <div className="flex gap-2 flex-wrap">
                                {GROUPS.map(g => {
                                    const count = (rows || []).filter(r => g.reasons.includes(r.reason)).length;
                                    return (
                                        <button key={g.id} type="button" onClick={() => setGroup(g.id)}
                                            className={`px-3.5 py-2 rounded-control text-sm font-medium border transition-colors whitespace-nowrap ${group === g.id ? "bg-danger text-white border-danger" : "bg-white text-ink-muted border-line hover:bg-danger-soft"}`}>
                                            {g.label} <span className={group === g.id ? "text-rose-100" : "text-ink-subtle"}>({count})</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {error ? (
                            <div className="py-12 text-center text-danger text-sm">{error}</div>
                        ) : rows === null ? (
                            <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-danger" /></div>
                        ) : shown.length === 0 ? (
                            <div className="py-14 text-center text-ink-subtle text-sm">
                                <Bell className="mb-2 mx-auto text-ink-subtle shrink-0 h-10 w-10" aria-hidden />
                                {group === "asked" ? tx("אף לקוח לא ביקש להסיר את עצמו") : tx("אין לקוחות ברשימה הזו")}
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="bg-surface-muted border-b border-line text-xs text-ink-muted font-semibold">
                                            <th className="text-start px-5 py-3">{tx("שם")}</th>
                                            <th className="text-start px-5 py-3 hidden sm:table-cell">{tx("טלפון")}</th>
                                            <th className="text-start px-5 py-3">{tx("איך")}</th>
                                            <th className="text-start px-5 py-3">{tx("מתי")}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-line">
                                        {shown.map(r => (
                                            <tr key={r.client_id} className="hover:bg-surface-muted transition-colors">
                                                <td className="px-5 py-3.5">
                                                    <Link href={`/clients/${r.client_id}`} className="font-medium text-ink hover:text-danger">
                                                        {r.full_name}
                                                    </Link>
                                                    {r.is_club_member && <span className="ms-1.5 text-[10px] bg-warning-soft text-warning px-1.5 py-0.5 rounded-full font-bold">{tx("מועדון")}</span>}
                                                    <div className="text-xs text-ink-subtle sm:hidden" dir="ltr">{r.phone}</div>
                                                </td>
                                                <td className="px-5 py-3.5 text-ink-muted hidden sm:table-cell" dir="ltr">{r.phone || "—"}</td>
                                                <td className="px-5 py-3.5">
                                                    <span className={`inline-block text-xs font-medium px-2.5 py-0.5 rounded-full border ${REASON[r.reason].cls}`}>{REASON[r.reason].label}</span>
                                                </td>
                                                <td className="px-5 py-3.5 text-ink-muted text-xs whitespace-nowrap">
                                                    {r.opted_out_at ? new Date(r.opted_out_at).toLocaleDateString(intl()) : "—"}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            </AppShell>
        </RequireAuth>
    );
}
