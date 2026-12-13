"use client";

// How many card payments a link to pay is split into — the business sets it, the client doesn't choose (the owner,
// 2026-12-13). Shown only when the business takes cards (PayMe connected, GET /api/payment-requests/card) and the sum
// is from ₪5. Used by the till and the appointment's payment window, next to "send a link to pay". Up to 3 payments for
// everyone; 4–12 only for the owner and the managers (the owner, 2026-12-13) — the server sends this user's limit.
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { tx } from "@/lib/i18n";

type Card = { card: boolean; max_installments: number; team_max: number; min_cents: number };
let cached: Promise<Card> | null = null;

export default function InstallmentsPicker({ value, onChange, amountCents }: {
    value: number; onChange: (n: number) => void; amountCents: number;
}) {
    const [card, setCard] = useState<Card | null>(null);
    useEffect(() => {
        cached ??= apiFetch<Card>("/api/payment-requests/card").catch(() => ({ card: false, max_installments: 1, team_max: 1, min_cents: 0 }));
        cached.then(setCard);
    }, []);
    const usable = !!card?.card && amountCents >= (card?.min_cents ?? 0);
    useEffect(() => { if (!usable && value !== 1) onChange(1); }, [usable, value, onChange]);
    if (!usable || !card) return null;
    return (
        <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="text-sm font-semibold text-slate-700">{tx("תשלומים באשראי")}</span>
            <select value={value} onChange={e => onChange(Number(e.target.value))}
                className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-sm font-bold text-slate-900">
                {Array.from({ length: card.max_installments }, (_, i) => i + 1).map(n => (
                    <option key={n} value={n}>
                        {n === 1 ? tx("תשלום אחד") : tx("{0} תשלומים", { 0: n })}{n > card.team_max ? ` ${tx("(מנהל)")}` : ""}
                    </option>
                ))}
            </select>
        </label>
    );
}
