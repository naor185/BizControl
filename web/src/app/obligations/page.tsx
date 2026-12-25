"use client";

import PickerBox from "@/components/ui/picker-box";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";

import { intl, tx } from "@/lib/i18n";
import { ArrowDownLeft, ArrowUpRight, Bell, CalendarDays, CreditCard, Pencil, Trash2 } from "lucide-react";
type Obligation = {
    id: string;
    title: string;
    counterparty: string | null;
    direction: "incoming" | "outgoing";
    total_amount_cents: number;
    monthly_payment_cents: number;
    day_of_month: number;
    start_date: string;
    months_paid: number;
    months_total: number;
    months_remaining: number;
    amount_paid_cents: number;
    amount_remaining_cents: number;
    status: "active" | "paused" | "completed";
    color: string;
    notes: string | null;
    created_at: string;
};

const fmt = (cents: number) =>
    (cents / 100).toLocaleString(intl(), { style: "currency", currency: "ILS", maximumFractionDigits: 0 });

const DIRECTION_COLORS = {
    incoming: { bg: "bg-success-soft", border: "border-success/25", badge: "bg-success-soft text-success", label: tx("מגיע לי"), icon: ArrowDownLeft },
    outgoing: { bg: "bg-warning-soft", border: "border-warning/25", badge: "bg-warning-soft text-warning", label: tx("אני חייב"), icon: ArrowUpRight },
};

const PRESET_COLORS = ["#f97316", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899", "#ef4444", "#eab308", "#06b6d4"];

// Reusable day picker — visual grid of days 1–28
function DayPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
    return (
        <div>
            <label className="text-xs font-semibold text-ink-muted mb-1 block">
                {tx("יום בחודש לתשלום")} <span className="text-danger">*</span>
            </label>
            <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: 28 }, (_, i) => String(i + 1)).map(d => (
                    <button
                        key={d}
                        type="button"
                        onClick={() => onChange(d)}
                        className={`h-8 rounded-control text-xs font-bold transition-all ${value === d
                            ? "bg-ink text-white"
                            : "bg-surface-muted text-ink-muted hover:bg-line"}`}
                    >
                        {d}
                    </button>
                ))}
            </div>
            {!value && <p className="text-xs text-danger mt-1">{tx("יש לבחור יום")}</p>}
        </div>
    );
}

// Obligation form (shared between create and edit)
function ObligationForm({
    initial,
    onSave,
    onCancel,
    isEdit,
}: {
    initial?: Partial<Obligation>;
    onSave: (data: any) => Promise<void>;
    onCancel: () => void;
    isEdit?: boolean;
}) {
    const [title, setTitle] = useState(initial?.title ?? "");
    const [counterparty, setCounterparty] = useState(initial?.counterparty ?? "");
    const [direction, setDirection] = useState<"incoming" | "outgoing">(initial?.direction ?? "outgoing");
    const [totalAmount, setTotalAmount] = useState(initial ? String((initial.total_amount_cents ?? 0) / 100) : "");
    const [monthlyPayment, setMonthlyPayment] = useState(initial ? String((initial.monthly_payment_cents ?? 0) / 100) : "");
    const [dayOfMonth, setDayOfMonth] = useState(initial?.day_of_month ? String(initial.day_of_month) : "");
    const [startDate, setStartDate] = useState(initial?.start_date ?? new Date().toISOString().slice(0, 10));
    const [color, setColor] = useState(initial?.color ?? "#f97316");
    const [notes, setNotes] = useState(initial?.notes ?? "");
    const [saving, setSaving] = useState(false);

    const predictedMonths = (() => {
        const t = parseFloat(totalAmount);
        const m = parseFloat(monthlyPayment);
        if (!t || !m || m <= 0) return null;
        return Math.ceil(t / m);
    })();

    const handleSave = async () => {
        if (!title.trim() || !totalAmount || !monthlyPayment) {
            toast.error(tx("יש למלא שם, סכום כולל ותשלום חודשי"));
            return;
        }
        if (!dayOfMonth) {
            toast.error(tx("יש לבחור יום בחודש לתשלום"));
            return;
        }
        const totalCents = Math.round(parseFloat(totalAmount) * 100);
        const monthlyCents = Math.round(parseFloat(monthlyPayment) * 100);
        if (totalCents <= 0 || monthlyCents <= 0) { toast.error(tx("הסכומים חייבים להיות חיוביים")); return; }
        if (monthlyCents > totalCents) { toast.error(tx("התשלום החודשי לא יכול לעלות על הסכום הכולל")); return; }

        setSaving(true);
        try {
            await onSave({
                title: title.trim(),
                counterparty: counterparty.trim() || null,
                direction,
                total_amount_cents: totalCents,
                monthly_payment_cents: monthlyCents,
                day_of_month: parseInt(dayOfMonth),
                start_date: startDate,
                color,
                notes: notes.trim() || null,
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="bg-white border border-line rounded-card shadow-lg p-5 space-y-4">
            <div className="text-base font-bold text-ink">
                {isEdit ? tx("עריכת התחייבות") : tx("הוסף התחייבות חדשה")}
            </div>

            {/* Direction toggle — only for new */}
            {!isEdit && (
                <div className="flex gap-2">
                    {(["outgoing", "incoming"] as const).map(d => (
                        <button type="button" key={d} onClick={() => setDirection(d)}
                            className={`flex-1 py-2 rounded-control text-sm font-bold border-2 transition-all ${direction === d
                                ? d === "outgoing" ? "bg-warning text-white border-warning" : "bg-success text-white border-success"
                                : "bg-white text-ink-muted border-line"}`}>
                            {d === "outgoing" ? tx("אני חייב") : tx("מגיע לי")}
                        </button>
                    ))}
                </div>
            )}

            <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                    <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("שם ההתחייבות *")}</label>
                    <input value={title} onChange={e => setTitle(e.target.value)} placeholder={tx("למשל: \"הלוואה מהבנק\"")}
                        className="w-full border border-line rounded-control px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-line-strong" />
                </div>
                <div className="col-span-2">
                    <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("צד שני (אופציונלי)")}</label>
                    <input value={counterparty} onChange={e => setCounterparty(e.target.value)} placeholder={tx("שם אדם / חברה")}
                        className="w-full border border-line rounded-control px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-line-strong" />
                </div>
                <div>
                    <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("סכום כולל (₪) *")}</label>
                    <input type="number" value={totalAmount} onChange={e => setTotalAmount(e.target.value)} placeholder="100000"
                        className="w-full border border-line rounded-control px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-line-strong" />
                </div>
                <div>
                    <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("תשלום חודשי (₪) *")}</label>
                    <input type="number" value={monthlyPayment} onChange={e => setMonthlyPayment(e.target.value)} placeholder="5000"
                        className="w-full border border-line rounded-control px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-line-strong" />
                </div>
                {!isEdit && (
                    <div className="col-span-2">
                        <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("תאריך התחלה")}</label>
                        <PickerBox type="date" label={tx("תאריך התחלה")} value={startDate} onChange={v => setStartDate(v)} className="w-full border border-line rounded-control px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-line-strong text-start" />
                    </div>
                )}
            </div>

            {/* Day picker — prominent */}
            <DayPicker value={dayOfMonth} onChange={setDayOfMonth} />

            {/* Preview */}
            {predictedMonths && dayOfMonth && totalAmount && (
                <div className="bg-brand-soft rounded-control px-4 py-3 text-sm text-brand-text border border-brand/25 space-y-1">
                    <div className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden /><span><strong>{predictedMonths}{tx(" חודשים")}</strong>{tx(" של תשלומים, כל ")}<strong>{dayOfMonth}</strong>{tx(" לחודש")}</span></div>
                    <div>{tx("סכום כולל לתשלום: ")}<strong>₪{parseFloat(totalAmount).toLocaleString(intl())}</strong></div>
                    {(() => {
                        const totalCents = Math.round(parseFloat(totalAmount) * 100);
                        const monthlyCents = Math.round(parseFloat(monthlyPayment) * 100);
                        const remainder = totalCents % monthlyCents;
                        return remainder > 0 ? (
                            <div className="text-xs text-brand-text">
                                {tx("התשלום האחרון:")} <strong>₪{(remainder / 100).toLocaleString(intl())}</strong> {tx("(שארית)")}
                            </div>
                        ) : null;
                    })()}
                </div>
            )}

            {/* Color */}
            <div>
                <label className="text-xs font-semibold text-ink-muted mb-2 block">{tx("צבע ביומן")}</label>
                <div className="flex gap-2 flex-wrap">
                    {PRESET_COLORS.map(c => (
                        <button type="button" key={c} onClick={() => setColor(c)}
                            style={{ backgroundColor: c }}
                            className={`w-7 h-7 rounded-full transition-all ${color === c ? "ring-2 ring-offset-2 ring-line-strong scale-110" : "hover:scale-105"}`} />
                    ))}
                </div>
            </div>

            <div>
                <label className="text-xs font-semibold text-ink-muted mb-1 block">{tx("הערות")}</label>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2}
                    className="w-full border border-line rounded-control px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-line-strong resize-none" />
            </div>

            <div className="flex gap-2 pt-1">
                <button type="button" onClick={handleSave} disabled={saving}
                    className="flex-1 bg-ink text-white font-bold py-2.5 rounded-control text-sm hover:bg-ink-muted disabled:opacity-50 transition-colors">
                    {saving ? tx("שומר...") : isEdit ? tx("✓ שמור שינויים") : tx("✓ שמור + סמן ביומן")}
                </button>
                <button type="button" onClick={onCancel}
                    className="px-5 border border-line rounded-control text-sm text-ink-muted hover:bg-surface-muted">
                    {tx("ביטול")}
                </button>
            </div>
        </div>
    );
}

type PayPopup = { id: string; defaultAmount: number; title: string };

// Which obligations are due this month and not yet paid
function calcOverdue(obligations: Obligation[]): Obligation[] {
    const today = new Date();
    return obligations.filter(ob => {
        if (ob.status !== "active") return false;
        const start = new Date(ob.start_date);
        let elapsed = (today.getFullYear() - start.getFullYear()) * 12
            + (today.getMonth() - start.getMonth());
        if (today.getDate() >= ob.day_of_month) elapsed += 1;
        elapsed = Math.max(0, Math.min(elapsed, ob.months_total));
        return ob.months_paid < elapsed;
    });
}

export default function ObligationsPage() {
    const [obligations, setObligations] = useState<Obligation[]>([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [editingOb, setEditingOb] = useState<Obligation | null>(null);
    const [markingId, setMarkingId] = useState<string | null>(null);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [payPopup, setPayPopup] = useState<PayPopup | null>(null);
    const [payAmount, setPayAmount] = useState("");
    const [dismissedAlerts, setDismissedAlerts] = useState<Set<string>>(new Set());

    const load = useCallback(async () => {
        try {
            setLoading(true);
            const data = await apiFetch<Obligation[]>("/api/obligations");
            setObligations(data);
        } catch { toast.error(tx("שגיאה בטעינה")); }
        finally { setLoading(false); }
    }, []);

    useEffect(() => { load(); }, [load]);

    // Load dismissed alerts from sessionStorage
    useEffect(() => {
        try {
            const raw = sessionStorage.getItem("ob_alerts_dismissed");
            if (raw) setDismissedAlerts(new Set(JSON.parse(raw)));
        } catch { /* ignore */ }
    }, []);

    const dismissAlert = (id: string) => {
        setDismissedAlerts(prev => {
            const next = new Set(prev).add(id);
            sessionStorage.setItem("ob_alerts_dismissed", JSON.stringify([...next]));
            return next;
        });
    };

    const handleCreate = async (data: any) => {
        await apiFetch<Obligation>("/api/obligations", { method: "POST", body: JSON.stringify(data) });
        toast.success(tx("התחייבות נוספה — תשלומים סומנו ביומן"));
        setShowForm(false);
        load();
    };

    const handleEdit = async (data: any) => {
        if (!editingOb) return;
        await apiFetch(`/api/obligations/${editingOb.id}`, { method: "PATCH", body: JSON.stringify(data) });
        toast.success(tx("עודכן — היומן עודכן אוטומטית"));
        setEditingOb(null);
        load();
    };

    const openPayPopup = (ob: Obligation) => {
        setPayAmount(String(ob.monthly_payment_cents / 100));
        setPayPopup({ id: ob.id, defaultAmount: ob.monthly_payment_cents / 100, title: ob.title });
    };

    const handleMarkPaid = async (id: string, amountCents?: number) => {
        setMarkingId(id);
        try {
            await apiFetch(`/api/obligations/${id}/mark-paid`, {
                method: "POST",
                body: JSON.stringify({ amount_cents: amountCents ?? null }),
            });
            toast.success(tx("תשלום סומן ✓"));
            setPayPopup(null);
            // Clear alert for this obligation
            dismissAlert(id);
            load();
        } catch (e: any) { toast.error(e?.message || tx("שגיאה")); }
        finally { setMarkingId(null); }
    };

    const submitPayPopup = () => {
        if (!payPopup) return;
        const amount = parseFloat(payAmount);
        if (!amount || amount <= 0) { toast.error(tx("יש להזין סכום חיובי")); return; }
        handleMarkPaid(payPopup.id, Math.round(amount * 100));
    };

    const handleUnmarkPaid = async (id: string) => {
        setMarkingId(id);
        try {
            await apiFetch(`/api/obligations/${id}/unmark-paid`, { method: "POST" });
            load();
        } catch (e: any) { toast.error(e?.message || tx("שגיאה")); }
        finally { setMarkingId(null); }
    };

    const handleDelete = async (id: string) => {
        try {
            await apiFetch(`/api/obligations/${id}`, { method: "DELETE" });
            toast.success(tx("נמחק"));
            setDeletingId(null);
            load();
        } catch { toast.error(tx("שגיאה במחיקה")); }
    };

    const active = obligations.filter(o => o.status !== "completed");
    const completed = obligations.filter(o => o.status === "completed");
    const overdueAlerts = calcOverdue(obligations).filter(o => !dismissedAlerts.has(o.id));

    // ── Monthly cashflow from all active obligations ──────────────────────────
    const monthlyCashflow = useMemo(() => {
        const map: Record<string, {
            out: number; in: number;
            items: { title: string; amount: number; direction: string }[];
        }> = {};

        for (const ob of obligations) {
            if (ob.status === "completed") continue;
            const { total_amount_cents: total, monthly_payment_cents: monthly, months_total, start_date, direction, title } = ob;
            const remainder = total % monthly;
            const [sy, sm] = start_date.split("-").map(Number);

            for (let i = 0; i < months_total; i++) {
                const rawMonth = sm + i;
                const year = sy + Math.floor((rawMonth - 1) / 12);
                const month = ((rawMonth - 1) % 12) + 1;
                const key = `${year}-${String(month).padStart(2, "0")}`;
                const isLast = i === months_total - 1;
                const amount = isLast && remainder > 0 ? remainder : monthly;

                if (!map[key]) map[key] = { out: 0, in: 0, items: [] };
                if (direction === "outgoing") map[key].out += amount;
                else map[key].in += amount;
                map[key].items.push({ title, amount, direction });
            }
        }

        return Object.entries(map)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, data]) => {
                const [y, m] = key.split("-").map(Number);
                return {
                    key,
                    label: new Date(y, m - 1, 1).toLocaleDateString(intl(), { month: "long", year: "numeric" }),
                    out: data.out,
                    inflow: data.in,
                    net: data.in - data.out,
                    items: data.items,
                };
            });
    }, [obligations]);

    return (
        <RequireAuth>
            <AppShell title={tx("התחייבויות")}>
                <div className="max-w-3xl mx-auto space-y-6 pb-12">

                    {/* Due-date alert banner */}
                    {overdueAlerts.length > 0 && (
                        <div className="bg-warning-soft border-2 border-warning rounded-card p-4 space-y-2 shadow-raised">
                            <div className="flex items-center gap-2 mb-1">
                                <Bell className="shrink-0 h-5 w-5" aria-hidden />
                                <span className="font-bold text-warning text-sm">
                                    {overdueAlerts.length === 1
                                        ? tx("יש לך התחייבות לתשלום החודש שעדיין לא שולמה")
                                        : tx("יש לך {0} התחייבויות לתשלום החודש שעדיין לא שולמו", { 0: overdueAlerts.length })}
                                </span>
                            </div>
                            {overdueAlerts.map(ob => (
                                <div key={ob.id} className="flex items-center justify-between gap-3 bg-white rounded-control px-3 py-2 border border-warning/25">
                                    <div>
                                        <span className="font-semibold text-ink text-sm">{ob.title}</span>
                                        <span className="text-xs text-ink-muted ms-2">{tx("• יום ")}{ob.day_of_month}{tx(" לחודש • ")}{fmt(ob.monthly_payment_cents)}</span>
                                    </div>
                                    <div className="flex gap-2 shrink-0">
                                        <button type="button" onClick={() => dismissAlert(ob.id)}
                                            className="text-xs px-3 py-1.5 rounded-control border border-line text-ink-muted hover:bg-surface-muted">
                                            {tx("אחר כך")}
                                        </button>
                                        <button type="button" onClick={() => openPayPopup(ob)}
                                            className="text-xs px-3 py-1.5 rounded-control bg-warning text-white font-bold hover:bg-warning/90">
                                            {tx("שלם עכשיו")}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Header */}
                    <div className="flex items-center justify-between">
                        <div>
                            <h1 className="text-2xl font-black text-ink">{tx("התחייבויות פיננסיות")}</h1>
                            <p className="text-sm text-ink-muted mt-0.5">{tx("מעקב הלוואות, חובות וגבייה — מסומן אוטומטית ביומן")}</p>
                        </div>
                        {!showForm && !editingOb && (
                            <button type="button" onClick={() => setShowForm(true)}
                                className="bg-ink text-white font-bold px-4 py-2.5 rounded-control text-sm hover:bg-ink-muted transition-colors shadow">
                                {tx("+ הוסף התחייבות")}
                            </button>
                        )}
                    </div>

                    {/* Summary cards */}
                    {!loading && active.length > 0 && (
                        <div className="grid grid-cols-2 gap-3">
                            <div className="bg-warning-soft border border-warning/25 rounded-card p-4">
                                <div className="text-xs text-warning font-semibold mb-1">{tx("אני חייב (נשאר)")}</div>
                                <div className="text-xl font-black text-warning" dir="ltr">
                                    {fmt(active.filter(o => o.direction === "outgoing").reduce((s, o) => s + o.amount_remaining_cents, 0))}
                                </div>
                            </div>
                            <div className="bg-success-soft border border-success/25 rounded-card p-4">
                                <div className="text-xs text-success font-semibold mb-1">{tx("מגיע לי (נשאר)")}</div>
                                <div className="text-xl font-black text-success" dir="ltr">
                                    {fmt(active.filter(o => o.direction === "incoming").reduce((s, o) => s + o.amount_remaining_cents, 0))}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Monthly cashflow table */}
                    {!loading && monthlyCashflow.length > 0 && (
                        <MonthlyCashflow rows={monthlyCashflow} />
                    )}

                    {/* Create form */}
                    {showForm && (
                        <ObligationForm
                            onSave={handleCreate}
                            onCancel={() => setShowForm(false)}
                        />
                    )}

                    {/* Edit form */}
                    {editingOb && (
                        <ObligationForm
                            initial={editingOb}
                            onSave={handleEdit}
                            onCancel={() => setEditingOb(null)}
                            isEdit
                        />
                    )}

                    {loading && <div className="text-center py-16 text-ink-subtle">{tx("טוען...")}</div>}

                    {/* Active obligations */}
                    {!loading && active.length > 0 && (
                        <div className="space-y-3">
                            <div className="text-xs font-bold text-ink-muted uppercase tracking-wider px-1">{tx("פעילות")}</div>
                            {active.map(ob => (
                                <ObligationCard key={ob.id} ob={ob}
                                    onMarkPaid={openPayPopup}
                                    onUnmark={handleUnmarkPaid}
                                    onEdit={() => setEditingOb(ob)}
                                    onDelete={setDeletingId}
                                    markingId={markingId} />
                            ))}
                        </div>
                    )}

                    {/* Completed */}
                    {!loading && completed.length > 0 && (
                        <div className="space-y-3">
                            <div className="text-xs font-bold text-ink-subtle uppercase tracking-wider px-1">{tx("הושלמו ✓")}</div>
                            {completed.map(ob => (
                                <ObligationCard key={ob.id} ob={ob}
                                    onMarkPaid={openPayPopup}
                                    onUnmark={handleUnmarkPaid}
                                    onEdit={() => setEditingOb(ob)}
                                    onDelete={setDeletingId}
                                    markingId={markingId} />
                            ))}
                        </div>
                    )}

                    {/* Empty */}
                    {!loading && obligations.length === 0 && !showForm && (
                        <div className="text-center py-20 text-ink-subtle">
                            <CreditCard className="mb-3 mx-auto text-ink-subtle shrink-0 h-12 w-12" aria-hidden />
                            <div className="font-semibold text-ink-muted mb-1">{tx("אין התחייבויות עדיין")}</div>
                            <div className="text-sm">{tx("הוסף הלוואה, חוב או גבייה ותראה אותם ביומן")}</div>
                        </div>
                    )}

                    {/* Pay popup */}
                    {payPopup && (
                        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4" onClick={() => setPayPopup(null)}>
                            <div className="bg-white rounded-card shadow-overlay p-6 max-w-sm w-full text-start" onClick={e => e.stopPropagation()}>
                                <div className="text-lg font-bold text-ink mb-1">{tx("✓ סמן תשלום")}</div>
                                <div className="text-sm text-ink-muted mb-4">{payPopup.title}</div>
                                <label htmlFor="pay-amount-input" className="text-xs font-semibold text-ink-muted mb-1 block">
                                    {tx("סכום ששולם (₪)")}
                                    <span className="text-ink-subtle font-normal ms-1">{tx("— ברירת מחדל: ")}{payPopup.defaultAmount.toLocaleString(intl())}</span>
                                </label>
                                <input
                                    id="pay-amount-input"
                                    type="number"
                                    value={payAmount}
                                    onChange={e => setPayAmount(e.target.value)}
                                    onKeyDown={e => e.key === "Enter" && submitPayPopup()}
                                    placeholder={String(payPopup.defaultAmount)}
                                    autoFocus
                                    className="w-full border border-line rounded-control px-3 py-2.5 text-base font-bold text-ink focus:outline-none focus:ring-2 focus:ring-line-strong mb-4"
                                />
                                <div className="flex gap-2">
                                    <button type="button" onClick={() => setPayPopup(null)}
                                        className="flex-1 border border-line rounded-control py-2.5 text-sm text-ink-muted hover:bg-surface-muted">
                                        {tx("ביטול")}
                                    </button>
                                    <button type="button" onClick={submitPayPopup} disabled={markingId === payPopup.id}
                                        className="flex-1 bg-ink text-white font-bold py-2.5 rounded-control text-sm hover:bg-ink-muted disabled:opacity-50">
                                        {markingId === payPopup.id ? tx("שומר...") : tx("✓ אשר תשלום")}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Delete confirm */}
                    {deletingId && (
                        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4" onClick={() => setDeletingId(null)}>
                            <div className="bg-white rounded-card shadow-overlay p-6 max-w-sm w-full text-center" onClick={e => e.stopPropagation()}>
                                <Trash2 className="mb-3 mx-auto text-ink-subtle shrink-0 h-10 w-10" aria-hidden />
                                <div className="font-bold text-ink mb-2">{tx("מחיקת התחייבות")}</div>
                                <p className="text-sm text-ink-muted mb-5">{tx("הרשומה והאירוע ביומן יימחקו. לא ניתן לשחזר.")}</p>
                                <div className="flex gap-2">
                                    <button type="button" onClick={() => setDeletingId(null)} className="flex-1 border border-line rounded-control py-2 text-sm text-ink-muted">{tx("ביטול")}</button>
                                    <button type="button" onClick={() => handleDelete(deletingId)} className="flex-1 bg-danger text-white rounded-control py-2 text-sm font-bold">{tx("מחק")}</button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </AppShell>
        </RequireAuth>
    );
}

type CashflowRow = {
    key: string;
    label: string;
    out: number;
    inflow: number;
    net: number;
    items: { title: string; amount: number; direction: string }[];
};

function MonthlyCashflow({ rows }: { rows: CashflowRow[] }) {
    const [expanded, setExpanded] = useState<string | null>(null);
    const nowKey = (() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    })();

    return (
        <div className="bg-white border border-line rounded-card overflow-hidden shadow-raised">
            <div className="px-4 py-3 bg-surface-muted border-b border-line">
                <div className="text-sm font-bold text-ink">{tx("תזרים חודשי — יציאות ולכניסות")}</div>
                <div className="text-xs text-ink-subtle mt-0.5">{tx("לפי כל ההתחייבויות הפעילות")}</div>
            </div>

            {/* Column headers */}
            <div className="grid grid-cols-4 gap-2 px-4 py-2 text-[10px] font-bold text-ink-subtle uppercase border-b border-line">
                <div>{tx("חודש")}</div>
                <div className="text-center text-warning">{tx("יוצא")}</div>
                <div className="text-center text-success">{tx("נכנס")}</div>
                <div className="text-center">{tx("מאזן")}</div>
            </div>

            <div className="divide-y divide-line">
                {rows.map(row => {
                    const isCurrent = row.key === nowKey;
                    const isPast = row.key < nowKey;
                    const isOpen = expanded === row.key;
                    return (
                        <div key={row.key}>
                            <button
                                type="button"
                                onClick={() => setExpanded(isOpen ? null : row.key)}
                                className={`w-full grid grid-cols-4 gap-2 px-4 py-2.5 text-start transition-colors hover:bg-surface-muted ${isCurrent ? "bg-brand-soft" : ""}`}
                            >
                                <div className={`text-xs font-semibold ${isPast ? "text-ink-subtle" : isCurrent ? "text-brand-text font-bold" : "text-ink"}`}>
                                    {isCurrent && <span className="inline-block w-1.5 h-1.5 rounded-full bg-brand me-1 mb-0.5" />}
                                    {row.label}
                                </div>
                                <div className="text-center text-xs font-bold text-warning" dir="ltr">
                                    {row.out > 0 ? `−${fmt(row.out)}` : "—"}
                                </div>
                                <div className="text-center text-xs font-bold text-success" dir="ltr">
                                    {row.inflow > 0 ? `+${fmt(row.inflow)}` : "—"}
                                </div>
                                <div className={`text-center text-xs font-black ${row.net >= 0 ? "text-success" : "text-danger"}`} dir="ltr">
                                    {row.net >= 0 ? "+" : ""}{fmt(row.net)}
                                </div>
                            </button>

                            {/* Breakdown per obligation */}
                            {isOpen && (
                                <div className="bg-surface-muted px-4 py-2 space-y-1 border-t border-line">
                                    {row.items.map((item, i) => (
                                        <div key={i} className="flex justify-between text-xs text-ink-muted">
                                            <span className={item.direction === "outgoing" ? "text-warning" : "text-success"}>
                                                {item.direction === "outgoing" ? <ArrowUpRight className="inline h-3.5 w-3.5 me-1 align-[-2px]" aria-hidden /> : <ArrowDownLeft className="inline h-3.5 w-3.5 me-1 align-[-2px]" aria-hidden />}{item.title}
                                            </span>
                                            <span className="font-bold" dir="ltr">{fmt(item.amount)}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {/* Footer total */}
            <div className="grid grid-cols-4 gap-2 px-4 py-3 bg-surface-muted border-t border-line">
                <div className="text-xs font-bold text-ink-muted">{tx("סה״כ כולל")}</div>
                <div className="text-center text-xs font-black text-warning" dir="ltr">
                    −{fmt(rows.reduce((s, r) => s + r.out, 0))}
                </div>
                <div className="text-center text-xs font-black text-success" dir="ltr">
                    +{fmt(rows.reduce((s, r) => s + r.inflow, 0))}
                </div>
                <div className={`text-center text-xs font-black ${rows.reduce((s, r) => s + r.net, 0) >= 0 ? "text-success" : "text-danger"}`} dir="ltr">
                    {fmt(rows.reduce((s, r) => s + r.net, 0))}
                </div>
            </div>
        </div>
    );
}

function ObligationCard({ ob, onMarkPaid, onUnmark, onEdit, onDelete, markingId }: {
    ob: Obligation;
    onMarkPaid: (ob: Obligation) => void;
    onUnmark: (id: string) => void;
    onEdit: () => void;
    onDelete: (id: string) => void;
    markingId: string | null;
}) {
    const d = DIRECTION_COLORS[ob.direction];
    const pct = ob.months_total > 0 ? Math.round((ob.months_paid / ob.months_total) * 100) : 100;
    const isCompleted = ob.status === "completed";
    const busy = markingId === ob.id;

    return (
        <div className={`rounded-card border-2 p-4 ${d.bg} ${d.border} ${isCompleted ? "opacity-60" : ""}`}>
            <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-0.5 ${d.badge}`}><d.icon className="h-3 w-3" aria-hidden />{d.label}</span>
                        {isCompleted && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface-muted text-ink-muted">{tx("✓ הושלם")}</span>}
                        <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: ob.color }} />
                    </div>
                    <div className="font-bold text-ink text-base mt-1">{ob.title}</div>
                    {ob.counterparty && <div className="text-xs text-ink-muted mt-0.5">{ob.counterparty}</div>}
                </div>
                <div className="flex gap-1 shrink-0">
                    <button type="button" onClick={onEdit} className="text-ink-subtle hover:text-brand-text transition-colors text-sm px-1.5" title={tx("ערוך")} aria-label={tx("ערוך")}><Pencil className="h-3.5 w-3.5" aria-hidden /></button>
                    <button type="button" onClick={() => onDelete(ob.id)} className="text-ink-subtle hover:text-danger transition-colors text-xl leading-none px-1" title={tx("מחק")}>×</button>
                </div>
            </div>

            {/* Progress bar */}
            <div className="mb-3">
                <div className="flex justify-between text-xs text-ink-muted mb-1">
                    <span>{ob.months_paid}{tx(" מתוך ")}{ob.months_total}{tx(" חודשים שולמו")}</span>
                    <span className="font-bold">{pct}%</span>
                </div>
                <div className="h-2.5 bg-white/60 rounded-full overflow-hidden border border-white">
                    <div className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: ob.color }} />
                </div>
            </div>

            {/* Amounts grid */}
            <div className="grid grid-cols-3 gap-2 mb-3">
                <div className="bg-white/70 rounded-control p-2.5 text-center">
                    <div className="text-[10px] text-ink-muted font-medium">{tx("סה״כ")}</div>
                    <div className="text-sm font-black text-ink" dir="ltr">{fmt(ob.total_amount_cents)}</div>
                </div>
                <div className="bg-white/70 rounded-control p-2.5 text-center">
                    <div className="text-[10px] text-ink-muted font-medium">{tx("שולם")}</div>
                    <div className="text-sm font-black text-success" dir="ltr">{fmt(ob.amount_paid_cents)}</div>
                </div>
                <div className="bg-white/70 rounded-control p-2.5 text-center">
                    <div className="text-[10px] text-ink-muted font-medium">{tx("נשאר")}</div>
                    <div className="text-sm font-black text-ink" dir="ltr">{fmt(ob.amount_remaining_cents)}</div>
                </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-ink-muted">
                    {tx("כל")} <strong>{ob.day_of_month}</strong>{tx(" לחודש • ")}{fmt(ob.monthly_payment_cents)}{tx("/חודש")}
                    {ob.months_remaining > 0 && <>{tx(" • עוד ")}<strong>{ob.months_remaining}</strong>{tx(" חודשים")}</>}
                </div>
                {!isCompleted && (
                    <div className="flex gap-1.5 shrink-0">
                        {ob.months_paid > 0 && (
                            <button type="button" onClick={() => onUnmark(ob.id)} disabled={busy}
                                className="text-xs px-2.5 py-1.5 rounded-control border border-line bg-white text-ink-muted hover:bg-surface-muted disabled:opacity-50 transition-colors" title={tx("בטל תשלום אחרון")}>
                                ↩
                            </button>
                        )}
                        <button type="button" onClick={() => onMarkPaid(ob)} disabled={busy}
                            className="text-xs px-3 py-1.5 rounded-control bg-ink text-white font-bold hover:bg-ink-muted disabled:opacity-50 transition-colors">
                            {busy ? "..." : tx("✓ שולם")}
                        </button>
                    </div>
                )}
            </div>

            {ob.notes && <div className="mt-2 text-xs text-ink-muted italic">{ob.notes}</div>}
        </div>
    );
}
