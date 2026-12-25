"use client";
// "ללקוח יש קופון — להשתמש?" (the owner, 2026-12-01): when a client is picked at the till or on a payment, the coupons
// they can use now — one sent to them in a broadcast, their birthday coupon, a raffle prize's code
// (GET /api/coupons/for-client, app/services/coupons.for_client). One tap puts the code in the coupon field. A coupon
// with a lowest price says so, and can't be picked while the sum is below it.
import { useEffect, useState } from "react";
import { TicketPercent, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { tx, intl } from "@/lib/i18n";

export interface OfferedCoupon {
    code: string;
    discount_percent: number;
    min_amount_cents: number | null;
    label: string;
    kind: "coupon" | "birthday" | "lucky";
}

const KIND: Record<OfferedCoupon["kind"], string> = { coupon: "קופון", birthday: "קופון יום הולדת", lucky: "קוד פרס מהגרלה" };

export default function ClientCouponOffer({ clientId, amountCents, activeCode, onUse }: {
    clientId: string | null | undefined;
    amountCents: number;                  // the sum the coupon would come off — to say whether it reaches the minimum
    activeCode?: string | null;           // the code already in the field — not offered again
    onUse: (code: string) => void;
}) {
    const [offers, setOffers] = useState<OfferedCoupon[]>([]);
    const [dismissed, setDismissed] = useState(false);

    useEffect(() => {
        setOffers([]);
        setDismissed(false);
        if (!clientId) return;
        let alive = true;
        apiFetch<{ coupons: OfferedCoupon[] }>(`/api/coupons/for-client/${clientId}`)
            .then(r => { if (alive) setOffers(r.coupons || []); })
            .catch(() => {});
        return () => { alive = false; };
    }, [clientId]);

    const shown = offers.filter(o => o.code !== (activeCode || "").toUpperCase());
    if (dismissed || shown.length === 0) return null;

    return (
        <div role="status" className="rounded-control border border-warning/25 bg-warning-soft p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm font-bold text-warning">
                    <TicketPercent className="w-4 h-4 shrink-0" aria-hidden />
                    {shown.length === 1 ? tx("ללקוח יש קופון — להשתמש בו?") : tx("ללקוח יש {0} קופונים — להשתמש באחד?", { 0: shown.length })}
                </div>
                <button type="button" onClick={() => setDismissed(true)} aria-label={tx("לא עכשיו")} className="w-8 h-8 flex items-center justify-center rounded-full text-warning hover:bg-warning/15">
                    <X className="w-4 h-4" aria-hidden />
                </button>
            </div>
            {shown.map(o => {
                const short = !!o.min_amount_cents && amountCents > 0 && amountCents < o.min_amount_cents;
                const min = o.min_amount_cents ? (o.min_amount_cents / 100).toLocaleString(intl()) : null;
                return (
                    <div key={o.code} className="flex items-center justify-between gap-2 rounded-control bg-white border border-warning/25 px-3 py-2">
                        <div className="min-w-0 text-sm">
                            <div className="font-bold text-ink">
                                {tx(KIND[o.kind])} <span className="font-mono" dir="ltr">{o.code}</span> · {o.discount_percent}%
                            </div>
                            {min && (
                                <div className={`text-xs ${short ? "text-danger font-semibold" : "text-ink-muted"}`}>
                                    {short ? tx("לא חל כאן — הקופון מ-{0} ₪ ומעלה", { 0: min }) : tx("מ-{0} ₪ ומעלה", { 0: min })}
                                </div>
                            )}
                        </div>
                        <button type="button" disabled={short} onClick={() => onUse(o.code)}
                            className="shrink-0 min-h-9 px-3 rounded-control bg-warning text-white text-sm font-bold hover:bg-warning/90 disabled:opacity-40 disabled:cursor-not-allowed">
                            {tx("השתמש")}
                        </button>
                    </div>
                );
            })}
        </div>
    );
}
