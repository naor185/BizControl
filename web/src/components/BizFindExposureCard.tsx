"use client";

// BizFind's exposure on לוח בקרה — views (7 and 30 days), favourites, this month's appointment requests, the daily views,
// visible or hidden, the public profile. In the owner's mockup look since 2026-12-18 (four cells, the button to the
// BizFind settings: הגדרות ← נוכחות ציבורית).
import { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart, Bar, Tooltip, ResponsiveContainer, XAxis } from "recharts";
import { ClipboardList, ExternalLink, Eye, Heart, ScanSearch, TrendingUp, type LucideIcon } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { BIZFIND_URL } from "@/lib/config";
import { CARD, ICON_STROKE } from "@/lib/design";

import { tx, intl } from "@/lib/i18n";
interface BizFindStats {
    marketplace_visible: boolean;
    studio_slug: string;
    views: { last_7_days: number; last_30_days: number; total: number };
    favorites_count: number;
    booking_requests: { this_month: number; total: number };
    linked_clients: number;
    daily_views: { date: string; count: number }[];
}

export default function BizFindExposureCard() {
    const [stats, setStats] = useState<BizFindStats | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        apiFetch<BizFindStats>("/api/marketplace/my/analytics")
            .then(setStats)
            .catch(() => setStats(null))
            .finally(() => setLoading(false));
    }, []);

    if (loading) {
        return <div className={`${CARD} min-h-[260px] animate-pulse bg-slate-100/70 motion-reduce:animate-none`} />;
    }
    if (!stats) {
        return <div className={`${CARD} flex min-h-[160px] items-center justify-center p-8 text-center text-sm text-[var(--foreground-muted)]`}>{tx("נתוני החשיפה ב-BizFind לא זמינים כרגע")}</div>;
    }

    const metrics: { label: string; value: number; icon: LucideIcon; tone: string }[] = [
        { label: tx("צפיות 7 ימים"), value: stats.views.last_7_days, icon: Eye, tone: "text-blue-600" },
        { label: tx("צפיות 30 ימים"), value: stats.views.last_30_days, icon: TrendingUp, tone: "text-blue-600" },
        { label: tx("מועדפים"), value: stats.favorites_count, icon: Heart, tone: "text-rose-500" },
        { label: tx("בקשות תור החודש"), value: stats.booking_requests.this_month, icon: ClipboardList, tone: "text-violet-600" },
    ];

    return (
        <section className={`${CARD} flex min-w-0 flex-col overflow-hidden`}>
            <div className="px-4 sm:px-5 pt-4 sm:pt-5 flex items-center gap-2.5">
                <ScanSearch className="h-5 w-5 shrink-0 text-blue-600" strokeWidth={ICON_STROKE} aria-hidden />
                <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[17px] font-bold text-[var(--foreground)]">{tx("BizFind — חשיפה בשוק")}</h2>
                    <p className="truncate text-xs text-[var(--foreground-muted)]">{tx("ביצועי הפרופיל שלך באפליקציית החיפוש")}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <span className={`flex items-center gap-1.5 text-xs font-bold px-2 py-0.5 rounded-full ${stats.marketplace_visible ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${stats.marketplace_visible ? "bg-emerald-500" : "bg-slate-400"}`} />
                        {stats.marketplace_visible ? tx("גלוי") : tx("מוסתר")}
                    </span>
                    {stats.studio_slug && (
                        <a href={`${BIZFIND_URL}/b/${stats.studio_slug}`} target="_blank" rel="noopener"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
                            {tx("צפה")}<ExternalLink className="h-3.5 w-3.5" strokeWidth={ICON_STROKE} aria-hidden />
                        </a>
                    )}
                </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-4 sm:px-5 pt-3.5">
                {metrics.map(({ label, value, icon: Icon, tone }) => (
                    <div key={label} className="rounded-xl border border-slate-100 bg-[var(--background)] px-2 py-3 text-center">
                        <Icon className={`mx-auto h-5 w-5 ${tone}`} strokeWidth={ICON_STROKE} aria-hidden />
                        <div className="mt-1.5 text-2xl font-black tabular-nums text-[var(--foreground)]">{value.toLocaleString()}</div>
                        <div className="mt-0.5 text-[11px] leading-tight text-[var(--foreground-muted)]">{label}</div>
                    </div>
                ))}
            </div>
            {stats.daily_views.length > 0 && (
                <div className="px-4 sm:px-5 pt-3">
                    <div className="text-[11px] text-slate-400 mb-1 font-semibold">{tx("צפיות יומיות — 30 ימים אחרונים")}</div>
                    <ResponsiveContainer width="100%" height={36}>
                        <BarChart data={stats.daily_views} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
                            <XAxis dataKey="date" hide />
                            <Bar dataKey="count" radius={[3, 3, 0, 0]} fill="#2563EB" opacity={0.55} />
                            <Tooltip
                                formatter={(v) => [Number(v), tx("צפיות")]}
                                labelFormatter={(l) => new Date(l).toLocaleDateString(intl())}
                                contentStyle={{ fontSize: 11, borderRadius: 8 }}
                            />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            )}
            {!stats.marketplace_visible && (
                <p className="mx-4 sm:mx-5 mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    {tx("הפרופיל שלך לא גלוי ב-BizFind — הפעל כדי לקבל לקוחות חדשים")}
                </p>
            )}
            {/* BizFind's settings — הגדרות ← נוכחות ציבורית (app/automation, tab "public") */}
            <div className="mt-auto p-4 sm:p-5 pt-3">
                <Link href="/automation?tab=public"
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-blue-50 text-sm font-bold text-blue-700 transition hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40">
                    <ExternalLink className="h-4 w-4" strokeWidth={ICON_STROKE} aria-hidden />{tx("לניהול הפרופיל ב-BizFind")}
                </Link>
            </div>
        </section>
    );
}
