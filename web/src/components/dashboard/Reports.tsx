"use client";

// לוח בקרה's greeting and its full reports, moved here as they were (2026-12-18, the owner's mockup): the daily
// collection report (today's appointments and till sales, record a payment, approve a reported payment) and the
// calendar's fill — today, this week, this month.
import { ChartPie, Crown } from "lucide-react";
import { imgUrl } from "@/lib/api";
import { Widget } from "./ui";
import { ICON_STROKE } from "@/lib/design";
import { intl, tx } from "@/lib/i18n";

// ── the greeting ──
function greeting(hour: number): string {
    if (hour >= 5 && hour < 12) return tx("בוקר טוב");
    if (hour >= 12 && hour < 17) return tx("צהריים טובים");
    if (hour >= 17 && hour < 21) return tx("ערב טוב");
    return tx("לילה טוב");
}

/** "בוקר טוב, נאור" by the hour on the viewer's own clock; behind it the business's own BizFind cover picture, or a
 *  quiet gradient — never one business's art for another. */
export function Welcome({ firstName, coverUrl }: { firstName: string; coverUrl: string | null }) {
    const hello = greeting(new Date().getHours());
    return (
        <div className="relative -mx-5 -mt-5 overflow-hidden border-b border-slate-200 bg-gradient-to-l from-blue-50 via-[var(--background)] to-sky-50">
            {coverUrl && (
                <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imgUrl(coverUrl)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
                    {/* the words stay readable — the picture fades out under them */}
                    <div className="absolute inset-0 rtl:bg-gradient-to-l ltr:bg-gradient-to-r from-[var(--background)] via-[var(--background)]/85 to-[var(--background)]/20" />
                </>
            )}
            <div className="relative px-5 sm:px-7 pt-6 pb-14 sm:pb-16">
                <h2 className="flex items-center gap-2 text-2xl sm:text-[28px] font-black tracking-tight text-[var(--foreground)] text-balance">
                    <Crown className="h-7 w-7 shrink-0 text-amber-500" strokeWidth={ICON_STROKE} aria-hidden />
                    {firstName ? `${hello}, ${firstName}` : hello}
                </h2>
                <p className="mt-1 text-sm sm:text-base text-[var(--foreground-muted)]">{tx("הנה תמונת המצב של העסק שלך היום")}</p>
            </div>
        </div>
    );
}

// ── the calendar's fill ──
export type OccupancyPeriod = { percent: number; count: number };
export type OccupancyData = { today: OccupancyPeriod; this_week: OccupancyPeriod; last_week: OccupancyPeriod; this_month: OccupancyPeriod; last_month: OccupancyPeriod };

function FillRow({ label, now, before, beforeLabel }: { label: string; now: OccupancyPeriod; before?: OccupancyPeriod; beforeLabel?: string }) {
    const tone = now.percent >= 75 ? "bg-emerald-500" : now.percent >= 40 ? "bg-sky-500" : "bg-slate-400";
    return (
        <div>
            <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold text-[var(--foreground)]">{label}</span>
                <span className="text-xl font-black text-[var(--foreground)] tabular-nums">{now.percent}%</span>
            </div>
            <div className="mt-1.5 h-2.5 rounded-full bg-slate-100 overflow-hidden" role="progressbar"
                aria-valuenow={now.percent} aria-valuemin={0} aria-valuemax={100} aria-label={tx("מילוי היומן {0}", { 0: label })}>
                <div className={`h-full rounded-full ${tone}`} style={{ width: `${now.percent}%`, transition: "width 0.8s ease" }} />
            </div>
            <div className="mt-1 text-xs text-slate-500">
                <span className="font-bold text-slate-700">{now.count === 1 ? tx("תור אחד") : tx("{0} תורים", { 0: now.count })}</span>
                {before && ` · ${beforeLabel}: ${before.percent}%`}
            </div>
        </div>
    );
}

/** How much is booked and how many appointments — today, this week, this month. A card of its own under today's
 *  appointments (the owner, 2026-12-18: "bring it up under תורים היום, out of the rows below — neat and clear"). */
export function OccupancyCard({ occupancy }: { occupancy: OccupancyData }) {
    return (
        <Widget id="occupancy" title={tx("מילוי היומן")} icon={ChartPie}>
            <p className="-mt-2 mb-3 text-xs text-[var(--foreground-muted)]">{tx("כמה תורים יש, וכמה מזמן העבודה שלך כבר תפוס בהם")}</p>
            <div className="space-y-3.5">
                <FillRow label={tx("היום")} now={occupancy.today} />
                <FillRow label={tx("השבוע")} now={occupancy.this_week} before={occupancy.last_week} beforeLabel={tx("בשבוע שעבר")} />
                <FillRow label={tx("החודש")} now={occupancy.this_month} before={occupancy.last_month} beforeLabel={tx("בחודש שעבר")} />
            </div>
            <p className="mt-3 text-[11px] text-[var(--foreground-muted)]">{tx("לפי ימי העבודה ושעות היומן שבהגדרות")}</p>
        </Widget>
    );
}

// ── the daily collection report ──
export type DailyPayment = {
    appointment_id: string; client_id: string; client_name: string; client_phone: string; client_loyalty_points: number;
    starts_at: string; total_price_cents: number | null; deposit_amount_cents: number; paid_cents: number;
    remaining_cents: number; status: string; payment_sent_at: string | null; payment_verified_at: string | null;
};
// the parts add up to total_today_cents (refunds taken off)
export type TodayRevenue = {
    total_today_cents: number; appointments_today_cents: number; deposits_today_cents: number;
    earlier_appointments_cents: number; other_payments_cents: number; pos_revenue_cents: number; refunds_cents: number;
    deposits_today: { client_name: string; amount_cents: number; appointment_date: string }[];
    // each of today's till sales — rows under the appointments
    pos_sales_today?: { id: string; created_at: string; total_cents: number; method: string; client_id: string | null;
        client_name: string | null; client_phone: string | null; items_text: string; performer_name: string | null }[];
    date: string;
};

const fmt = (n: number) => n.toLocaleString(intl(), { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

// a till sale's method, in the daily table
const TILL_METHODS: Record<string, string> = { cash: tx("מזומן"), credit: tx("אשראי"), credit_card: tx("אשראי"), bit: "Bit",
    paybox: "PayBox", bank_transfer: tx("העברה"), other: tx("אחר") };

export function DailyReport({ dailyPayments, todayRevenue, onRecordPayment, onApproveReported }: {
    dailyPayments: DailyPayment[]; todayRevenue: TodayRevenue | null;
    onRecordPayment: (p: DailyPayment) => void; onApproveReported: (p: DailyPayment) => void;
}) {
    return (
        <div>
            <div className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
                <p className="text-xs text-slate-500">{tx("ניהול תשלומים לתורים של היום")}</p>
                <span className="px-2 py-1 bg-emerald-100 text-emerald-700 text-xs font-bold rounded-full">{tx("סנכרון חי")}</span>
            </div>
            {todayRevenue && (
                <div className="px-4 sm:px-6 py-3 bg-emerald-50 border-y border-emerald-100 flex items-center gap-6 flex-wrap">
                    <div>
                        <span className="text-xs text-emerald-600 font-semibold">{tx("💵 סה״כ נגבה היום")}</span>
                        <span className="text-xl font-black text-emerald-700 ms-2">{fmt(todayRevenue.total_today_cents / 100)}</span>
                    </div>
                    <div className="w-px bg-emerald-200 h-6 hidden sm:block" />
                    <div className="flex gap-x-4 gap-y-1 text-sm text-emerald-800 flex-wrap items-center">
                        <span className="text-xs text-emerald-600">{tx("מתוך זה:")}</span>
                        {[
                            { label: tx("תורים של היום"), cents: todayRevenue.appointments_today_cents },
                            { label: tx("מקדמות לתורים הבאים"), cents: todayRevenue.deposits_today_cents },
                            { label: tx("תשלומים על תורים קודמים"), cents: todayRevenue.earlier_appointments_cents },
                            { label: tx("מנויים, שיעורים ואחר"), cents: todayRevenue.other_payments_cents },
                            { label: tx("קופה"), cents: todayRevenue.pos_revenue_cents },
                        ].filter(p => p.cents > 0).map(p => (
                            <span key={p.label}>{p.label}: <strong>{fmt(p.cents / 100)}</strong></span>
                        ))}
                        {todayRevenue.refunds_cents > 0 && (
                            <span className="text-rose-600">{tx("החזרים: ")}<strong>−{fmt(todayRevenue.refunds_cents / 100)}</strong></span>
                        )}
                        {todayRevenue.total_today_cents === 0 && todayRevenue.refunds_cents === 0 && (
                            <span className="text-emerald-600">{tx("עוד לא נכנס כסף היום")}</span>
                        )}
                    </div>
                    {todayRevenue.deposits_today?.length > 0 && (
                        <div className="w-full flex gap-x-4 gap-y-1 text-xs flex-wrap text-violet-700">
                            {todayRevenue.deposits_today.map((d, i) => (
                                <span key={i}>
                                    {tx("💰 מקדמה")} {d.client_name}: <strong>{fmt(d.amount_cents / 100)}</strong>
                                    <span className="text-violet-400">{tx(" (תור ")}{new Date(d.appointment_date).toLocaleDateString(intl())})</span>
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            )}
            <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                    <thead>
                        <tr className="bg-slate-50 text-slate-500 text-xs font-bold uppercase tracking-wide border-b border-slate-100">
                            <th className="px-4 sm:px-6 py-3">{tx("לקוח")}</th>
                            <th className="px-4 sm:px-6 py-3">{tx("שעה")}</th>
                            <th className="px-4 sm:px-6 py-3">{tx("סה״כ")}</th>
                            <th className="px-4 sm:px-6 py-3">{tx("שולם")}</th>
                            <th className="px-4 sm:px-6 py-3 text-emerald-600">{tx("יתרה")}</th>
                            <th className="px-4 sm:px-6 py-3">{tx("פעולות")}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                        {dailyPayments.length === 0 && !todayRevenue?.pos_sales_today?.length ? (
                            <tr><td colSpan={6} className="px-6 py-12 text-center text-slate-400">{tx("לא נמצאו תורים להיום")}</td></tr>
                        ) : dailyPayments.map(p => (
                            <tr key={p.appointment_id} className="hover:bg-slate-50/80 transition-colors">
                                <td className="px-4 sm:px-6 py-4">
                                    <div className="font-semibold text-slate-800">{p.client_name}</div>
                                    <div className="text-xs text-slate-400">{p.client_phone}</div>
                                </td>
                                <td className="px-4 sm:px-6 py-4 text-slate-600">
                                    {new Date(p.starts_at).toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" })}
                                </td>
                                <td className="px-4 sm:px-6 py-4 font-semibold text-slate-700" dir="ltr">
                                    {(p.total_price_cents ?? 0) > 0 ? fmt((p.total_price_cents ?? 0) / 100) : <span className="text-slate-300 font-normal">—</span>}
                                </td>
                                <td className="px-4 sm:px-6 py-4 text-slate-500" dir="ltr">{fmt(p.paid_cents / 100)}</td>
                                <td className="px-4 sm:px-6 py-4">
                                    {!((p.total_price_cents ?? 0) > 0)
                                        // no price on the appointment — nothing to say it is fully paid
                                        ? <span className="text-xs text-slate-400">{tx("לא נקבע מחיר")}</span>
                                        : p.remaining_cents > 0
                                        ? <span className="font-bold text-rose-500 bg-rose-50 px-2 py-0.5 rounded-full" dir="ltr">{fmt(p.remaining_cents / 100)}</span>
                                        : <span className="font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">{tx("שולם ✨")}</span>
                                    }
                                </td>
                                <td className="px-4 sm:px-6 py-4">
                                    <div className="flex flex-col gap-1.5">
                                        <a href={`/clients/${p.client_id}`} className="px-3 py-1.5 bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg text-center hover:bg-slate-200 transition">
                                            {tx("כרטיס לקוח")}
                                        </a>
                                        <button type="button" onClick={() => onRecordPayment(p)}
                                            className="px-3 py-1.5 bg-black text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition">
                                            {tx("הקלט תשלום 💳")}
                                        </button>
                                        {p.payment_sent_at && !p.payment_verified_at && (
                                            <button type="button" onClick={() => onApproveReported(p)}
                                                className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 transition animate-pulse">
                                                {tx("אשר קבלתי ✅")}
                                            </button>
                                        )}
                                    </div>
                                </td>
                            </tr>
                        ))}
                        {/* today's till sales — the "קופה" in the line above, each one (the owner, 2026-10-29) */}
                        {(todayRevenue?.pos_sales_today || []).map(t => (
                            <tr key={`pos-${t.id}`} className="bg-emerald-50/30">
                                <td className="px-4 sm:px-6 py-4">
                                    <div className="font-semibold text-slate-800">{t.client_name || tx("לקוח מזדמן")}</div>
                                    <div className="text-xs text-slate-500">
                                        {tx("קופה")}{t.items_text ? ` — ${t.items_text}` : ""}
                                        {t.performer_name ? tx(" · מכר/ה: {0}", { 0: t.performer_name }) : ""}
                                    </div>
                                </td>
                                <td className="px-4 sm:px-6 py-4 text-slate-600">
                                    {new Date(t.created_at).toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" })}
                                </td>
                                <td className="px-4 sm:px-6 py-4 font-semibold text-slate-700" dir="ltr">{fmt(t.total_cents / 100)}</td>
                                <td className="px-4 sm:px-6 py-4 text-slate-500" dir="ltr">{fmt(t.total_cents / 100)}</td>
                                <td className="px-4 sm:px-6 py-4">
                                    <span className="font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                                        {tx("שולם · {0}", { 0: TILL_METHODS[t.method] || t.method })}
                                    </span>
                                </td>
                                <td className="px-4 sm:px-6 py-4">
                                    <a href={t.client_id ? `/clients/${t.client_id}` : "/payments"}
                                        className="block px-3 py-1.5 bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg text-center hover:bg-slate-200 transition">
                                        {t.client_id ? tx("כרטיס לקוח") : tx("לתשלומים")}
                                    </a>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
