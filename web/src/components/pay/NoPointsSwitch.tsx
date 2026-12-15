"use client";

// "No club points on this payment" — one switch for the payment window and the till (the owner, 2026-12-15: a club
// member paying for a course earns no points on it). Shown only for a club member; on — the server gives no points for
// this payment (crud/payment.create_payment, pos_checkout, a payment request when it's paid). A change here shows
// in both places.
import { Crown } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { tx } from "@/lib/i18n";

export default function NoPointsSwitch({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
    return (
        <button
            type="button"
            onClick={() => onChange(!value)}
            aria-pressed={value}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-colors ${value ? "bg-amber-50 border-amber-300" : "bg-slate-50 border-slate-200"}`}
        >
            <span className={`flex items-center gap-1.5 text-xs font-bold ${value ? "text-amber-800" : "text-slate-500"}`}>
                <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden />
                {tx("בלי נקודות מועדון על התשלום הזה")}
            </span>
            <Switch as="span" size="sm" checked={value} onColor="bg-amber-500" />
        </button>
    );
}
