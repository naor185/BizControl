"use client";

import { toast } from "@/lib/toast";
import { useEffect, useMemo, useState } from "react";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import { apiFetch, downloadReceipt, downloadPosReceipt, voidPosTransaction, getCurrentUserRole } from "@/lib/api";
import { Receipt, Banknote, CreditCard, Smartphone, Wallet, Landmark, MoreHorizontal, Calendar, ChevronLeft, type LucideIcon } from "lucide-react";

import Link from "next/link";

import { tx, intl } from "@/lib/i18n";
import { undoneWords, type Undone } from "@/lib/creditSummary";
type Payment = {
    id: string;
    client_id: string;
    appointment_id: string | null;       // a membership / class payment has none
    amount_cents: number;
    currency: string;
    type: string;
    status: string;
    method: string;
    created_at: string;
    notes?: string | null;
    client?: {
        id: string;
        full_name: string | null;
        is_walk_in: boolean;
    } | null;
};

type PosTransaction = {
    id: string;
    client_name: string | null;
    cashier_name: string | null;
    performer_name?: string | null;   // who sold the items (chosen at the till)
    total_cents: number;
    discount_cents: number;
    method: string;
    items_count: number;
    items_text?: string;              // what was sold ("קעקוע + עגיל")
    created_at: string;
};

// Unified entry for display
type Entry = {
    id: string;
    amount_cents: number;
    method: string;
    type: string;  // "payment" | "deposit" | "refund" | "pos_sale"
    created_at: string;
    notes?: string | null;
    clientId?: string | null;
    clientName?: string | null;
    isWalkIn?: boolean;
    isPos?: boolean;
    paymentId?: string; // only for regular payments (for receipt/invoice download)
    posTxnId?: string; // only for POS entries (for receipt download / void)
};

const METHODS: { key: string; label: string; icon: LucideIcon }[] = [
    { key: "all", label: tx("הכל"), icon: Receipt },
    { key: "cash", label: tx("מזומן"), icon: Banknote },
    { key: "credit_card", label: tx("אשראי"), icon: CreditCard },
    { key: "bit", label: tx("ביט"), icon: Smartphone },
    { key: "paybox", label: tx("פייבוקס"), icon: Wallet },
    { key: "bank_transfer", label: tx("העברה בנקאית"), icon: Landmark },
    { key: "other", label: tx("אחר"), icon: MoreHorizontal },
];

const METHOD_LABELS: Record<string, string> = {
    cash: tx("מזומן"),
    credit_card: tx("אשראי"),
    bit: tx("ביט"),
    paybox: tx("פייבוקס"),
    bank_transfer: tx("העברה בנקאית"),
    installment: tx("תשלומים"),
    other: tx("אחר"),
};

// One neutral style for every method — no per-method rainbow, matching the
// rest of the app's move to a monochrome palette. Only the monthly total
// itself keeps its green/red color (see mTotal below).
const METHOD_PILL_CLASS = "bg-surface-muted text-ink-muted";

const currentMonthKey = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
})();

export default function Page() {
    const role = getCurrentUserRole();
    const isSuperadmin = role === "superadmin";
    const canCredit = role === "owner" || role === "admin" || role === "superadmin";

    const [entries, setEntries] = useState<Entry[]>([]);
    const [loading, setLoading] = useState(true);
    const [err, setErr] = useState<string | null>(null);
    const [selectedMethods, setSelectedMethods] = useState<Set<string>>(new Set());
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [creditingId, setCreditingId] = useState<string | null>(null);
    const [isCrediting, setIsCrediting] = useState(false);
    const [voidingPosId, setVoidingPosId] = useState<string | null>(null);
    const [isVoidingPos, setIsVoidingPos] = useState(false);
    const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set([currentMonthKey]));

    const toggleMonth = (key: string) => {
        setExpandedMonths(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

    const toggleMethod = (key: string) => {
        if (key === "all") {
            setSelectedMethods(new Set());
            return;
        }
        setSelectedMethods(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

    const loadPayments = async () => {
        try {
            setLoading(true);
            const [payments, posTxns] = await Promise.all([
                apiFetch<Payment[]>("/api/payments"),
                apiFetch<PosTransaction[]>("/api/pos/history?days=365").catch(() => [] as PosTransaction[]),
            ]);

            const fromPayments: Entry[] = payments
                .filter(p => !p.notes?.startsWith("[מערכת]"))
                .map(p => ({
                    id: p.id,
                    amount_cents: p.amount_cents,
                    method: p.method,
                    type: p.type,
                    created_at: p.created_at,
                    notes: p.notes,
                    clientId: p.client?.id ?? p.client_id ?? null,
                    clientName: p.client?.full_name ?? null,
                    isWalkIn: p.client?.is_walk_in ?? false,
                    isPos: false,
                    paymentId: p.id,
                }));

            const fromPos: Entry[] = posTxns.map(t => ({
                id: `pos-${t.id}`,
                amount_cents: t.total_cents,
                method: t.method,
                type: "pos_sale",
                created_at: t.created_at,
                notes: (t.items_text ? tx("קופה — {0}", { 0: t.items_text }) : tx("קופה — {0} פריטים", { 0: t.items_count }))
                    + (t.discount_cents > 0 ? tx(", הנחה ₪{0}", { 0: (t.discount_cents / 100).toFixed(0) }) : "")
                    + (t.performer_name ? tx(" · מכר/ה: {0}", { 0: t.performer_name }) : ""),
                clientId: null,
                clientName: t.client_name,
                isWalkIn: false,
                isPos: true,
                paymentId: undefined,
                posTxnId: t.id,
            }));

            const merged = [...fromPayments, ...fromPos].sort(
                (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            );
            setEntries(merged);
        } catch (e: any) {
            setErr(e?.message || tx("שגיאה בטעינת תשלומים"));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadPayments();
    }, []);

    const handleDelete = async () => {
        if (!deletingId) return;
        try {
            setIsDeleting(true);
            await apiFetch(`/api/payments/${deletingId}`, { method: "DELETE" });
            setDeletingId(null);
            loadPayments();
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה במחיקת תשלום"));
        } finally {
            setIsDeleting(false);
        }
    };

    const handleCredit = async () => {
        if (!creditingId) return;
        try {
            setIsCrediting(true);
            const credit = await apiFetch<{ undone?: Undone }>(`/api/payments/${creditingId}/credit`, { method: "POST" });
            toast.success(tx("זיכוי הופק בהצלחה") + undoneWords(credit.undone));
            setCreditingId(null);
            loadPayments();
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה בהפקת זיכוי"));
        } finally {
            setIsCrediting(false);
        }
    };

    const handleVoidPos = async () => {
        if (!voidingPosId) return;
        try {
            setIsVoidingPos(true);
            await voidPosTransaction(voidingPosId);
            toast.success(tx("העסקה בוטלה"));
            setVoidingPosId(null);
            loadPayments();
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה בביטול העסקה"));
        } finally {
            setIsVoidingPos(false);
        }
    };

    const fmt = (cents: number) =>
        (cents / 100).toLocaleString(intl(), { style: "currency", currency: "ILS" });

    // Filter by method (multi-select)
    const filtered = useMemo(() =>
        selectedMethods.size === 0 ? entries : entries.filter(e => selectedMethods.has(e.method)),
        [entries, selectedMethods]
    );

    // Group by month
    const byMonth = useMemo(() => {
        const groups: Record<string, Entry[]> = {};
        for (const e of filtered) {
            const d = new Date(e.created_at);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            if (!groups[key]) groups[key] = [];
            groups[key].push(e);
        }
        return Object.entries(groups).sort(([a], [b]) => b.localeCompare(a));
    }, [filtered]);

    // Current month totals by method
    const totals = useMemo(() => {
        const t: Record<string, number> = {};
        for (const e of entries) {
            const d = new Date(e.created_at);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            if (key !== currentMonthKey) continue;
            if (e.type === "refund") continue;
            if (e.notes?.startsWith("[מערכת]")) continue;
            t[e.method] = (t[e.method] || 0) + e.amount_cents;
        }
        return t;
    }, [entries]);

    const monthLabel = (key: string) => {
        const [year, month] = key.split("-");
        const d = new Date(Number(year), Number(month) - 1, 1);
        return d.toLocaleDateString(intl(), { month: "long", year: "numeric" });
    };

    const monthTotal = (es: Entry[]) =>
        es.filter(e => !e.notes?.startsWith("[מערכת]"))
          .reduce((s, e) => s + (e.type === "refund" ? -e.amount_cents : e.amount_cents), 0);

    const monthByMethod = (es: Entry[]) => {
        const t: Record<string, number> = {};
        for (const e of es) {
            if (e.type === "refund") continue;
            if (e.notes?.startsWith("[מערכת]")) continue;
            t[e.method] = (t[e.method] || 0) + e.amount_cents;
        }
        return t;
    };

    return (
        <RequireAuth>
            <AppShell title={tx("תשלומים")}>
                <div className="space-y-6">

                    {/* Current month totals */}
                    {!loading && !err && entries.length > 0 && (
                        <div>
                            <div className="flex items-center gap-1.5 text-xs text-ink-subtle font-semibold mb-2 px-1">
                                <Calendar className="w-3.5 h-3.5" />
                                {new Date().toLocaleDateString(intl(), { month: "long", year: "numeric" })} {tx("— סיכום חודש נוכחי")}
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3">
                                {METHODS.filter(m => m.key !== "all").map(m => (
                                    <div key={m.key} className="bg-white rounded-card border border-line shadow-raised p-2.5 sm:p-4 min-w-0">
                                        <m.icon className="w-5 h-5 sm:w-6 sm:h-6 mb-0.5 sm:mb-1 text-ink-subtle" />
                                        <div className="text-xs text-ink-muted font-medium truncate">{m.label}</div>
                                        <div className="text-base sm:text-lg font-black text-ink mt-0.5 sm:mt-1" dir="ltr">
                                            {fmt(totals[m.key] || 0)}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="bg-white rounded-dialog border border-line shadow-overlay overflow-hidden">
                        <div className="px-6 py-5 border-b border-line bg-surface-muted/50">
                            <h3 className="flex items-center gap-2 text-xl font-bold text-ink mb-4">
                                <Calendar className="w-5 h-5 text-ink-subtle" />
                                {tx("היסטוריית עסקאות לפי חודש")}
                            </h3>

                            {/* Filter buttons */}
                            <div className="flex flex-wrap gap-2">
                                {METHODS.map(m => (
                                    <button
                                        type="button"
                                        key={m.key}
                                        onClick={() => toggleMethod(m.key)}
                                        className={[
                                            "flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-bold transition-all border",
                                            m.key === "all"
                                                ? selectedMethods.size === 0
                                                    ? "bg-ink text-white border-ink-subtle shadow-lg"
                                                    : "bg-white text-ink-muted border-line hover:border-line-strong"
                                                : selectedMethods.has(m.key)
                                                    ? "bg-ink text-white border-ink-subtle shadow-lg"
                                                    : "bg-white text-ink-muted border-line hover:border-line-strong",
                                        ].join(" ")}
                                    >
                                        <m.icon className="w-4 h-4" /> {m.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {loading ? (
                            <div className="p-12 text-center text-ink-subtle">{tx("טוען נתונים...")}</div>
                        ) : err ? (
                            <div className="p-8 text-danger bg-danger-soft m-6 rounded-card border border-danger/25">{err}</div>
                        ) : byMonth.length === 0 ? (
                            <div className="p-12 text-center text-ink-subtle italic">{tx("לא נמצאו עסקאות")}</div>
                        ) : (
                            <div className="divide-y divide-line">
                                {byMonth.map(([monthKey, es]) => {
                                    const mTotal = monthTotal(es);
                                    const mByMethod = monthByMethod(es);
                                    const isCurrentMonth = monthKey === currentMonthKey;
                                    const isExpanded = expandedMonths.has(monthKey);
                                    return (
                                        <div key={monthKey}>
                                            <button
                                                type="button"
                                                onClick={() => toggleMonth(monthKey)}
                                                className={`w-full px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-start transition-colors ${isCurrentMonth ? "bg-surface-muted/70 hover:bg-line/70" : "bg-surface-muted hover:bg-surface-muted/70"}`}
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <ChevronLeft className={`h-5 w-5 text-ink-subtle transition-transform duration-200 motion-reduce:transition-none shrink-0 ${isExpanded ? "-rotate-90" : "ltr:rotate-180"}`} aria-hidden />
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="font-bold text-ink text-base shrink-0">{monthLabel(monthKey)}</span>
                                                            {isCurrentMonth && <span className="text-[10px] bg-ink-muted text-white px-2 py-0.5 rounded-full font-bold shrink-0">{tx("חודש נוכחי")}</span>}
                                                        </div>
                                                        <div className="flex flex-wrap items-center divide-x divide-line mt-1.5">
                                                            {Object.entries(mByMethod).map(([method, cents]) => (
                                                                <span key={method} className="text-xs font-semibold text-ink-muted whitespace-nowrap shrink-0 px-2.5 first:ps-0">
                                                                    {METHOD_LABELS[method] || method}: <span dir="ltr" className="text-ink">{fmt(cents)}</span>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="text-start shrink-0">
                                                    <div className="text-xs text-ink-subtle font-medium">{tx("סה״כ חודשי")}</div>
                                                    <div className={`text-xl font-black ${mTotal >= 0 ? "text-success" : "text-danger"}`} dir="ltr">
                                                        {fmt(Math.abs(mTotal))}
                                                    </div>
                                                </div>
                                            </button>

                                            <div className={isExpanded ? "divide-y divide-line" : "hidden"}>
                                                {[...es].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).map(e => (
                                                    <div key={e.id} className="px-4 sm:px-6 py-3 hover:bg-surface-muted/60 transition-colors group space-y-1.5">
                                                        {/* Row 1: who / how (right) — amount (left, own dir="ltr" element so RTL bidi never reorders the digits/₪) */}
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                                                {e.clientId ? (
                                                                    <Link href={`/clients/${e.clientId}`} className="text-sm font-bold text-brand-text hover:underline truncate max-w-40 shrink">
                                                                        {e.clientName || tx("ללא שם")}
                                                                    </Link>
                                                                ) : e.clientName ? (
                                                                    <span className="text-sm font-bold text-ink truncate max-w-40 shrink">{e.clientName}</span>
                                                                ) : (
                                                                    <span className="text-sm font-bold text-ink-subtle italic shrink-0">{tx("אנונימי")}</span>
                                                                )}
                                                                {e.isWalkIn && <span className="bg-surface-muted text-ink-muted text-[10px] px-1.5 py-0.5 rounded font-normal shrink-0">{tx("מזדמן")}</span>}
                                                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold shrink-0 ${METHOD_PILL_CLASS}`}>
                                                                    {METHOD_LABELS[e.method] || e.method}
                                                                </span>
                                                            </div>
                                                            <div className={`font-black text-base shrink-0`} dir="ltr">
                                                                <span className={e.type === "refund" ? "text-danger" : "text-ink"}>
                                                                    {e.type === "refund" ? "-" : ""}{fmt(e.amount_cents)}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        {/* Row 2: date + status (right) — action icons (left) */}
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                                                <span className="text-xs text-ink-subtle shrink-0">
                                                                    {new Date(e.created_at).toLocaleDateString(intl())}
                                                                </span>
                                                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold shrink-0 ${
                                                                    e.type === "refund" ? "bg-danger-soft text-danger" :
                                                                    e.type === "deposit" ? "bg-warning-soft text-warning" :
                                                                    e.type === "pos_sale" ? "bg-brand-soft-strong text-brand-text" :
                                                                    "bg-success-soft text-success"
                                                                }`}>
                                                                    {e.type === "refund" ? tx("זיכוי") : e.type === "deposit" ? tx("מקדמה") : e.type === "pos_sale" ? tx("קופה") : tx("תשלום")}
                                                                </span>
                                                                {e.notes && !e.notes.startsWith("[מערכת]") && (
                                                                    <span className="text-xs text-ink-subtle italic truncate max-w-45 hidden sm:inline">{e.notes}</span>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center gap-1 shrink-0">
                                                            {e.paymentId && (
                                                                <>
                                                                    {/* Download receipt PDF */}
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => downloadReceipt(e.paymentId!)}
                                                                        className="text-ink hover:text-brand-text transition-colors p-1.5 rounded-control hover:bg-brand-soft"
                                                                        title={tx("הורד קבלה PDF")}
                                                                    >
                                                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                                                        </svg>
                                                                    </button>
                                                                    {/* Issue credit note — owner/admin/superadmin, only for non-refund entries */}
                                                                    {canCredit && e.type !== "refund" && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setCreditingId(e.paymentId!)}
                                                                            className="text-ink hover:text-warning transition-colors p-1.5 rounded-control hover:bg-warning-soft"
                                                                            title={tx("הוצא זיכוי")}
                                                                        >
                                                                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                                                                            </svg>
                                                                        </button>
                                                                    )}
                                                                    {/* Hard delete — superadmin only */}
                                                                    {isSuperadmin && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setDeletingId(e.paymentId!)}
                                                                            className="text-ink hover:text-danger transition-colors p-1.5 rounded-control hover:bg-danger-soft"
                                                                            title={tx("מחק תשלום לצמיתות (סופר-אדמין)")}
                                                                        >
                                                                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                                            </svg>
                                                                        </button>
                                                                    )}
                                                                </>
                                                            )}
                                                            {e.posTxnId && (
                                                                <>
                                                                    {/* Download receipt PDF */}
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => downloadPosReceipt(e.posTxnId!)}
                                                                        className="text-ink hover:text-brand-text transition-colors p-1.5 rounded-control hover:bg-brand-soft"
                                                                        title={tx("הורד קבלה PDF")}
                                                                    >
                                                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                                                        </svg>
                                                                    </button>
                                                                    {/* Void POS transaction — owner/admin/superadmin */}
                                                                    {canCredit && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setVoidingPosId(e.posTxnId!)}
                                                                            className="text-ink hover:text-danger transition-colors p-1.5 rounded-control hover:bg-danger-soft"
                                                                            title={tx("בטל עסקת קופה")}
                                                                        >
                                                                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                                                            </svg>
                                                                        </button>
                                                                    )}
                                                                </>
                                                            )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>

                {/* Credit Note Confirmation Modal */}
                {creditingId && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4">
                        <div className="bg-white rounded-dialog w-full max-w-sm shadow-overlay overflow-hidden p-6 text-center animate-in zoom-in-95 duration-200">
                            <div className="w-16 h-16 bg-warning-soft text-warning rounded-full flex items-center justify-center mx-auto mb-4">
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                                </svg>
                            </div>
                            <h3 className="text-xl font-bold text-ink mb-2">{tx("הוצאת זיכוי")}</h3>
                            <p className="text-sm text-ink-muted mb-6">
                                {tx("יופק מסמך זיכוי מול הקבלה המקורית של תשלום זה.")}
                                <br />
                                <span className="text-warning font-semibold mt-2 block">
                                    {tx("הקבלה המקורית תסומן כ\"זוכתה\" ולא ניתן לבטל פעולה זו.")}
                                </span>
                            </p>
                            <div className="flex justify-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setCreditingId(null)}
                                    disabled={isCrediting}
                                    className="px-5 py-2.5 text-sm font-semibold text-ink-muted bg-surface-muted hover:bg-line rounded-control transition-colors"
                                >
                                    {tx("ביטול")}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleCredit}
                                    disabled={isCrediting}
                                    className="px-5 py-2.5 text-sm font-semibold text-white bg-warning hover:bg-warning/90 rounded-control shadow-lg ring-1 ring-warning transition-colors disabled:opacity-50"
                                >
                                    {isCrediting ? tx("מפיק זיכוי...") : tx("כן, הוצא זיכוי")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Void POS Transaction Confirmation Modal — owner/admin/superadmin */}
                {voidingPosId && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4">
                        <div className="bg-white rounded-dialog w-full max-w-sm shadow-overlay overflow-hidden p-6 text-center animate-in zoom-in-95 duration-200">
                            <div className="w-16 h-16 bg-danger-soft text-danger rounded-full flex items-center justify-center mx-auto mb-4">
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </div>
                            <h3 className="text-xl font-bold text-ink mb-2">{tx("ביטול עסקת קופה")}</h3>
                            <p className="text-sm text-ink-muted mb-6">
                                {tx("העסקה תבוטל והמלאי שנוכה יוחזר אוטומטית.")}
                                <br />
                                <span className="text-danger font-bold mt-2 block">
                                    {tx("לא ניתן לבטל פעולה זו.")}
                                </span>
                            </p>
                            <div className="flex justify-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setVoidingPosId(null)}
                                    disabled={isVoidingPos}
                                    className="px-5 py-2.5 text-sm font-semibold text-ink-muted bg-surface-muted hover:bg-line rounded-control transition-colors"
                                >
                                    {tx("ביטול")}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleVoidPos}
                                    disabled={isVoidingPos}
                                    className="px-5 py-2.5 text-sm font-semibold text-white bg-danger hover:bg-danger/90 rounded-control shadow-lg ring-1 ring-danger transition-colors disabled:opacity-50"
                                >
                                    {isVoidingPos ? tx("מבטל...") : tx("כן, בטל עסקה")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Hard Delete Confirmation Modal — superadmin only */}
                {deletingId && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4">
                        <div className="bg-white rounded-dialog w-full max-w-sm shadow-overlay overflow-hidden p-6 text-center animate-in zoom-in-95 duration-200">
                            <div className="w-16 h-16 bg-danger-soft text-danger rounded-full flex items-center justify-center mx-auto mb-4">
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                            </div>
                            <h3 className="text-xl font-bold text-ink mb-2">{tx("מחיקה מלאה — סופר-אדמין")}</h3>
                            <p className="text-sm text-ink-muted mb-6">
                                {tx("פעולה זו תמחק לצמיתות את התשלום, הקבלה/חשבונית, וכל זיכוי מקושר.")}
                                <br />
                                <span className="text-danger font-bold mt-2 block">
                                    {tx("לא ניתן לבטל פעולה זו. השתמש רק לצורכי בדיקות ופיתוח.")}
                                </span>
                            </p>
                            <div className="flex justify-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setDeletingId(null)}
                                    disabled={isDeleting}
                                    className="px-5 py-2.5 text-sm font-semibold text-ink-muted bg-surface-muted hover:bg-line rounded-control transition-colors"
                                >
                                    {tx("ביטול")}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDelete}
                                    disabled={isDeleting}
                                    className="px-5 py-2.5 text-sm font-semibold text-white bg-danger hover:bg-danger/90 rounded-control shadow-lg ring-1 ring-danger transition-colors disabled:opacity-50"
                                >
                                    {isDeleting ? tx("מוחק...") : tx("מחק לצמיתות")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </AppShell>
        </RequireAuth>
    );
}
