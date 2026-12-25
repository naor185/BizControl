"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

import { CircleCheck, Frown, Printer } from "lucide-react";
// Empty string = relative URL → Next.js rewrites proxy /api/* to backend (same as lib/api.ts)
const API_BASE = (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/$/, "");

type ReceiptItem = {
  description: string;
  quantity: number;
  unit_price_ils: number;
  total_price_ils: number;
  total_with_vat_ils?: number;   // the line as paid — with its share of the VAT
};

type Receipt = {
  id: string;
  doc_type: string;
  doc_type_label: string;
  doc_number: number;
  status: string;
  issued_at: string;
  client_name: string | null;
  client_phone: string | null;
  business_name: string | null;
  business_number: string | null;
  business_address: string | null;
  business_city: string | null;
  business_phone: string | null;
  business_email: string | null;
  business_logo_url: string | null;
  subtotal_ils: number;
  vat_rate: number | null;
  shows_vat?: boolean;            // what the receipt shows about its VAT (services/vat.py)
  vat_note?: string | null;
  vat_amount_ils: number;
  total_ils: number;
  tip_ils: number;
  payment_method: string | null;
  payment_method_label: string;
  notes: string | null;
  items: ReceiptItem[];
  points_earned: number | null;
  loyalty_points_total: number | null;
};

function fmt(n: number) {
  return `₪${Math.abs(n).toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function PublicReceiptPage() {
  const params = useParams();
  const id = params.id as string;

  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetch(`${API_BASE}/api/public/receipts/${id}`)
      .then((r) => {
        if (!r.ok) throw new Error("קבלה לא נמצאה");
        return r.json();
      })
      .then(setReceipt)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-muted" dir="rtl">
        <p className="text-ink-muted text-lg">טוען קבלה...</p>
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-muted" dir="rtl">
        <div className="text-center">
          <Frown className="mx-auto mb-2 h-7 w-7 text-ink-subtle" aria-hidden />
          <p className="text-ink-muted">{error || "קבלה לא נמצאה"}</p>
        </div>
      </div>
    );
  }

  const hasVat = receipt.shows_vat ?? receipt.vat_amount_ils > 0;          // the server's word (services/vat.py)
  const vatNote = receipt.vat_note ?? (hasVat ? null : 'עוסק פטור, אינו חייב במע"מ');

  return (
    <>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; }
          .receipt-card { box-shadow: none !important; border: none !important; max-width: 100% !important; }
        }
      `}</style>
      <div className="min-h-screen bg-surface-muted py-8 px-4" dir="rtl">
        {/* Print button */}
        <div className="max-w-lg mx-auto mb-4 no-print flex justify-end">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-2 bg-white border border-line-strong text-ink px-4 py-2 rounded-control shadow-raised hover:bg-surface-muted text-sm font-medium transition"
          >
            <Printer className="h-4 w-4" aria-hidden />הדפסה / שמור PDF
          </button>
        </div>

        {/* Receipt card */}
        <div className="receipt-card max-w-lg mx-auto bg-white rounded-card shadow-lg overflow-hidden">
          {/* Header */}
          <div className="bg-[#1a1a2e] text-white px-6 py-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xl font-bold">{receipt.business_name || "העסק"}</p>
                <p className="text-ink-subtle text-sm mt-0.5">{receipt.doc_type_label}</p>
              </div>
              <div className="text-left">
                <p className="text-2xl font-bold">#{receipt.doc_number}</p>
                <p className="text-ink-subtle text-xs mt-0.5">{receipt.issued_at}</p>
              </div>
            </div>
          </div>

          {/* Business info */}
          {(receipt.business_number || receipt.business_address || receipt.business_phone || receipt.business_email) && (
            <div className="bg-surface-muted border-b border-line px-6 py-3 text-xs text-ink-muted flex flex-wrap gap-x-4 gap-y-1">
              {receipt.business_number && <span>ח.פ/ע.מ: {receipt.business_number}</span>}
              {receipt.business_address && <span>{receipt.business_address}{receipt.business_city ? `, ${receipt.business_city}` : ""}</span>}
              {receipt.business_phone && <span>טל: {receipt.business_phone}</span>}
              {receipt.business_email && <span>{receipt.business_email}</span>}
            </div>
          )}

          <div className="px-6 py-5 space-y-5">
            {/* Client */}
            {(receipt.client_name || receipt.client_phone) && (
              <div>
                <p className="text-xs font-semibold text-ink-subtle uppercase tracking-wide mb-1">לכבוד</p>
                {receipt.client_name && <p className="font-semibold text-ink">{receipt.client_name}</p>}
                {receipt.client_phone && <p className="text-sm text-ink-muted">{receipt.client_phone}</p>}
              </div>
            )}

            {/* Items */}
            <div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-surface-muted text-ink-muted text-xs">
                    <th className="text-right py-2 px-2 font-medium rounded-r-md">תיאור</th>
                    <th className="text-center py-2 px-2 font-medium">כמות</th>
                    <th className="text-left py-2 px-2 font-medium rounded-l-md">סה&quot;כ</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.items.map((item, i) => (
                    <tr key={i} className="border-b border-line">
                      <td className="py-2.5 px-2 text-ink">{item.description}</td>
                      <td className="py-2.5 px-2 text-center text-ink-muted">
                        {String(item.quantity).replace(/\.0+$/, "")}
                      </td>
                      <td className="py-2.5 px-2 text-left font-medium text-ink">
                        {fmt(item.total_with_vat_ils ?? item.total_price_ils)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div className="border-t border-line pt-3 space-y-1.5">
              {hasVat && (
                <>
                  <div className="flex justify-between text-sm text-ink-muted">
                    <span>סכום לפני מע&quot;מ</span>
                    <span>{fmt(receipt.subtotal_ils)}</span>
                  </div>
                  <div className="flex justify-between text-sm text-ink-muted">
                    <span>מע&quot;מ {receipt.vat_rate?.toFixed(0)}%</span>
                    <span>{fmt(receipt.vat_amount_ils)}</span>
                  </div>
                </>
              )}
              {receipt.tip_ils > 0 && (
                <div className="flex justify-between text-sm text-ink-muted">
                  <span>טיפ</span>
                  <span>{fmt(receipt.tip_ils)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-ink pt-1 border-t border-line">
                <span>סה&quot;כ לתשלום</span>
                <span className="text-lg">{fmt(receipt.total_ils)}</span>
              </div>
              {vatNote && (
                <p className="text-xs text-ink-subtle">* {vatNote}</p>
              )}
            </div>

            {/* Payment method */}
            {receipt.payment_method_label && (
              <div className="flex items-center gap-2 bg-success-soft text-success rounded-control px-4 py-2.5 text-sm">
                <CircleCheck className="shrink-0 h-4 w-4" aria-hidden />
                <span>שולם ב{receipt.payment_method_label}</span>
              </div>
            )}

            {/* Club member points */}
            {receipt.loyalty_points_total !== null && receipt.loyalty_points_total !== undefined && (
              <div className="bg-success-soft border border-success/25 rounded-control px-4 py-3 text-sm text-success">
                {receipt.points_earned ? (
                  <>
                    <p className="font-bold">⭐ בקנייה זו צברת {receipt.points_earned} נקודות למימוש בקנייה הבאה שלך!</p>
                    <p className="mt-0.5 text-success">סך הכל נקודות: {receipt.loyalty_points_total}</p>
                  </>
                ) : (
                  <p className="font-medium">⭐ סך הכל נקודות מועדון: {receipt.loyalty_points_total}</p>
                )}
              </div>
            )}

            {/* Notes */}
            {receipt.notes && (
              <div className="text-sm text-ink-muted bg-surface-muted rounded-control px-4 py-3">
                <span className="font-medium text-ink">הערות: </span>
                {receipt.notes}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="bg-surface-muted border-t border-line px-6 py-3 text-center text-xs text-ink-subtle">
            הופק באמצעות מערכת BizControl | מסמך ממוחשב
          </div>
        </div>
      </div>
    </>
  );
}
