"use client";

// What waits for the owner on לוח בקרה — moved here as they were (2026-12-18, the owner's mockup): the deposits to
// approve (with "קיבלתי", a reminder, approving without a deposit, WhatsApp, the client's picture of the payment), the
// payment reports ("שילמתי"), the gift cards bought in the shop. The compact widget (PendingActions) opens them; every
// action, check and message is the one the screen always had.
import Link from "next/link";
import { Bell, BellRing, ChevronLeft, CircleCheck, Gift, Lock, MessageCircle, TriangleAlert, Wallet } from "lucide-react";
import { toast } from "@/lib/toast";
import { apiFetch, imgUrl } from "@/lib/api";
import { whatsappNumber } from "@/lib/format";
import { ICON_STROKE } from "@/lib/design";
import { intl, tx } from "@/lib/i18n";

export type PendingGiftCard = {
    id: string; code: string; amount_ils: number; bonus_ils: number; recipient_name: string; buyer_name: string;
    buyer_phone: string; created_at: string;
};
export type PendingPayment = {
    appointment_id: string; client_id: string; client_name: string; client_phone: string; starts_at: string;
    total_price_cents: number; paid_cents: number; remaining_cents: number; payment_sent_at: string | null;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PendingDeposit = any;          // /api/appointments/pending-deposits — as the screen always read it

const fmt = (n: number) => n.toLocaleString(intl(), { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

function ListHead({ icon: Icon, title, hint, tone }: { icon: typeof Bell; title: string; hint: string; tone: string }) {
    return (
        <div className={`flex items-center gap-3 px-4 sm:px-5 py-3 ${tone}`}>
            <Icon className="h-5 w-5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden />
            <div className="min-w-0 flex-1">
                <div className="font-bold">{title}</div>
                <div className="text-xs opacity-90">{hint}</div>
            </div>
        </div>
    );
}

/** The deposits waiting — a client who tapped "שילמתי" on the payment page is marked, with the picture they sent. */
export function DepositsList({ deposits, onApprove, onReminder, sendingReminder, onWaive, waiving }: {
    deposits: PendingDeposit[]; onApprove: (d: PendingDeposit) => void;
    onReminder: (id: string) => void; sendingReminder: string | null;
    onWaive: (id: string) => void; waiving: string | null;
}) {
    if (deposits.length === 0) return null;
    return (
        <div id="pending-deposits" className="scroll-mt-24">
            <ListHead icon={Wallet} tone="bg-warning-soft text-warning" title={tx("ממתינים לאישור מקדמה")}
                hint={`${deposits.length}${tx(" תורים — לקוח שלחץ \"שילמתי\" בדף התשלום מסומן כאן, עם הצילום ששלח")}`} />
            <div className="divide-y divide-line">
                {deposits.map(d => (
                    <div key={d.appointment_id} className="px-4 sm:px-5 py-4 flex items-center gap-3 flex-wrap">
                        <div className="flex-1 min-w-0">
                            {/* the name opens the appointment itself in the calendar — no searching (the owner, 2026-12-13) */}
                            <Link href={`/calendar?appt=${d.appointment_id}`} className="inline-block min-h-6 font-semibold text-ink underline-offset-2 hover:underline hover:text-brand-text">{d.client_name}</Link>
                            <div className="text-xs text-ink-muted">
                                {d.title} · {d.starts_at ? new Date(d.starts_at).toLocaleDateString(intl()) + " " + new Date(d.starts_at).toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" }) : "—"}
                            </div>
                            <div className="text-xs font-bold text-warning mt-0.5">
                                {tx("מקדמה: ₪")}{(d.deposit_amount_cents / 100).toLocaleString()}
                            </div>
                            {d.payment_sent_at && (
                                <div className="mt-1 flex items-center gap-2">
                                    <span className="inline-flex items-center gap-1 text-xs font-bold text-success bg-success-soft border border-success/25 rounded-full px-2 py-0.5">
                                        <BellRing className="w-3 h-3" aria-hidden />{tx(" הלקוח דיווח ששילם · ")}{new Date(d.payment_sent_at).toLocaleString(intl(), { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}
                                    </span>
                                    {d.payment_proof_url && (
                                        <a href={imgUrl(d.payment_proof_url)} target="_blank" rel="noopener noreferrer" className="shrink-0" title={tx("הצילום ששלח הלקוח")}>
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={imgUrl(d.payment_proof_url)} alt={tx("צילום התשלום")} className="w-8 h-10 object-cover rounded border border-line" />
                                        </a>
                                    )}
                                </div>
                            )}
                            {/* Reminder status */}
                            <div className="mt-1">
                                {d.deposit_reminder_sent ? (
                                    <span className="inline-flex items-center gap-1 text-xs text-success bg-success-soft border border-success/25 rounded-full px-2 py-0.5">
                                        {tx("תזכורת נשלחה")}{d.deposit_reminder_sent_at ? ` · ${new Date(d.deposit_reminder_sent_at).toLocaleDateString(intl())}` : ""}
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 text-xs text-ink-subtle bg-surface-muted border border-line rounded-full px-2 py-0.5">
                                        {tx("טרם נשלחה תזכורת")}
                                    </span>
                                )}
                            </div>
                        </div>
                        {/* the whole width on a phone, wrapping — the green one first */}
                        <div className="w-full sm:w-auto flex gap-2 flex-wrap">
                            <button type="button" onClick={() => onApprove(d)}
                                className="inline-flex items-center gap-1 min-h-9 px-3 text-xs font-bold text-white bg-success rounded-control hover:bg-success/90 transition">
                                <CircleCheck className="w-3.5 h-3.5" aria-hidden /> {tx("קיבלתי")}
                            </button>
                            <button type="button" onClick={() => onReminder(d.appointment_id)} disabled={sendingReminder === d.appointment_id}
                                className="inline-flex items-center gap-1 min-h-9 px-3 text-xs font-semibold text-warning border border-warning/25 rounded-control hover:bg-warning-soft transition disabled:opacity-50"
                                title={tx("שלח תזכורת WhatsApp עכשיו")}>
                                <Bell className="w-3.5 h-3.5" aria-hidden /> {sendingReminder === d.appointment_id ? tx("שולח...") : tx("שלח תזכורת")}
                            </button>
                            <button type="button" onClick={() => onWaive(d.appointment_id)} disabled={waiving === d.appointment_id}
                                className="inline-flex items-center gap-1 min-h-9 px-3 text-xs font-semibold text-brand-text border border-brand/25 rounded-control hover:bg-brand-soft transition disabled:opacity-50"
                                title={tx("נועל את התור ללא גביית מקדמה")}>
                                <Lock className="w-3.5 h-3.5" aria-hidden /> {waiving === d.appointment_id ? "..." : tx("מאשר ללא מקדמה")}
                            </button>
                            <a href={`https://wa.me/${whatsappNumber(d.client_phone)}`} target="_blank" rel="noreferrer"
                                className="inline-flex items-center gap-1 min-h-9 px-3 text-xs font-semibold text-success border border-success/25 rounded-control hover:bg-success-soft transition">
                                <MessageCircle className="w-3.5 h-3.5" aria-hidden /> {tx("וואטסאפ")}
                            </a>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

/** Clients who marked "שילמתי" on an appointment's payment — approved here, after "לאשר קבלת תשלום מ-…?". */
export function PaymentReportsList({ reports, onChanged }: { reports: PendingPayment[]; onChanged: () => void }) {
    if (reports.length === 0) return null;
    return (
        <div id="payment-reports" className="scroll-mt-24">
            <ListHead icon={TriangleAlert} tone="bg-warning-soft text-warning"
                title={`${reports.length}${tx(" דיווחי תשלום ממתינים לאישור")}`} hint={tx("לקוחות שסימנו \"שילמתי\"")} />
            <div className="divide-y divide-line">
                {reports.map(p => (
                    <div key={p.appointment_id} className="px-4 sm:px-5 py-3 flex items-center gap-4 flex-wrap">
                        <div className="flex-1 min-w-0">
                            {/* the name opens the appointment itself in the calendar (the owner, 2026-12-13) */}
                            <Link href={`/calendar?appt=${p.appointment_id}`} className="font-semibold text-ink underline-offset-2 hover:underline hover:text-brand-text">{p.client_name}</Link>
                            <div className="text-xs text-ink-muted">{p.client_phone} · {new Date(p.starts_at).toLocaleDateString(intl())}</div>
                        </div>
                        <div className="text-start shrink-0">
                            <div className="font-bold text-danger" dir="ltr">{fmt(p.remaining_cents / 100)}</div>
                            <div className="text-xs text-ink-subtle">{tx("נותר לתשלום")}</div>
                        </div>
                        <div className="flex gap-2 shrink-0">
                            <a href={`/clients/${p.client_id}`}
                                className="px-3 py-1.5 bg-ink text-white text-xs font-semibold rounded-control hover:bg-ink-muted transition">
                                {tx("פתח לקוח")}
                            </a>
                            <button type="button"
                                onClick={async () => {
                                    if (confirm(tx("לאשר קבלת תשלום מ-{0}?", { 0: p.client_name }))) {
                                        try {
                                            await apiFetch(`/api/appointments/${p.appointment_id}/verify-payment`, { method: "POST" });
                                            toast.success(tx("התשלום התקבל ונרשם"));
                                        } catch (e) {
                                            toast.error((e as Error)?.message || tx("האישור לא נשמר"));
                                        }
                                        onChanged();
                                    }
                                }}
                                className="px-3 py-1.5 bg-success text-white text-xs font-semibold rounded-control hover:bg-success/90 transition">
                                {tx("אשר")}
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

/** Gift cards ordered in the public shop, waiting for their payment to be approved (on the gift cards screen). */
export function GiftCardsList({ cards }: { cards: PendingGiftCard[] }) {
    if (cards.length === 0) return null;
    return (
        <div id="pending-gift-cards" className="scroll-mt-24">
            <ListHead icon={Gift} tone="bg-warning-soft text-warning"
                title={`${cards.length}${tx(" גיפט קארד ממתינים לאישור תשלום")}`} hint={tx("הזמנות מהחנות הציבורית")} />
            <div className="divide-y divide-line">
                {cards.map(g => (
                    <div key={g.id} className="px-4 sm:px-5 py-3 flex items-center gap-4">
                        <div className="flex-1 min-w-0">
                            <div className="font-semibold text-ink">{g.buyer_name}</div>
                            <div className="text-xs text-ink-muted">{g.buyer_phone}{tx(" · לנמען: ")}{g.recipient_name}</div>
                        </div>
                        <div className="text-start shrink-0">
                            <div className="font-bold text-success" dir="ltr">{fmt(g.amount_ils)}</div>
                            {g.bonus_ils > 0 && <div className="text-xs text-ink-subtle">{tx("כולל בונוס ₪")}{g.bonus_ils.toFixed(0)}</div>}
                        </div>
                        <a href="/gift-cards"
                            className="px-3 py-1.5 bg-ink text-white text-xs font-semibold rounded-control hover:bg-ink-muted transition shrink-0">
                            {tx("לאישור")}
                        </a>
                    </div>
                ))}
            </div>
        </div>
    );
}

export type ActionRow = { key: string; title: string; sub: string; icon: typeof Bell; tone: "rose" | "amber" | "sky"; button: string; target: string };

const ROW_TONE = {
    rose:  "bg-danger-soft/80 border-danger/25 [&_.ico]:text-danger",
    amber: "bg-warning-soft/80 border-warning/25 [&_.ico]:text-warning",
    sky:   "bg-brand-soft/80 border-brand/25 [&_.ico]:text-brand-text",
};

/** The compact widget — one row for each kind of thing waiting; its button opens the full list below. */
export function PendingActionRows({ rows, onOpen }: { rows: ActionRow[]; onOpen: (target: string) => void }) {
    if (rows.length === 0) {
        return (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
                <CircleCheck className="h-8 w-8 text-success" strokeWidth={ICON_STROKE} aria-hidden />
                <p className="text-sm text-ink-muted">{tx("אין כרגע פעולות שמחכות לך")}</p>
            </div>
        );
    }
    return (
        <ul className="flex-1 space-y-2">
            {rows.map(r => (
                <li key={r.key} className={`flex items-center gap-3 rounded-control border px-3 py-2.5 ${ROW_TONE[r.tone]}`}>
                    <r.icon className="ico h-6 w-6 shrink-0" strokeWidth={ICON_STROKE} aria-hidden />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-ink">{r.title}</span>
                        <span className="block truncate text-xs text-ink-muted">{r.sub}</span>
                    </span>
                    {/* opens the full list to handle it — it approves nothing by itself */}
                    <button type="button" onClick={() => onOpen(r.target)} aria-label={`${r.title} — ${r.button}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-bold text-brand-text shadow-raised transition hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text/40">
                        {r.button}<ChevronLeft className="h-3.5 w-3.5 ltr:rotate-180" strokeWidth={ICON_STROKE} aria-hidden />
                    </button>
                </li>
            ))}
        </ul>
    );
}

