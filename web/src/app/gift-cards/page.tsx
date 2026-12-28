"use client";
import { cn } from "@/lib/utils";
import PickerBox from "@/components/ui/picker-box";
import PlanLock from "@/components/PlanLock";
import { Switch } from "@/components/ui/switch";
import { useState, useEffect, useCallback } from "react";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import { apiFetch } from "@/lib/api";
import { ChartColumn, CircleCheck, CreditCard, Gift, Hourglass, Link2, PartyPopper, Ticket } from "lucide-react";
import ShareLink from "@/components/ShareLink";
import CouponsPanel from "@/components/coupons/CouponsPanel";

import { tx, intl } from "@/lib/i18n";
interface GiftCard {
    id: string;
    code: string;
    amount_ils: number;
    balance_ils: number;
    used_ils: number;
    pct_used: number;
    recipient_name: string;
    recipient_email?: string;
    recipient_phone?: string;
    personal_message?: string;
    status: string;
    expires_at?: string;
    is_expired: boolean;
    created_at: string;
    buyer_name?: string;
    buyer_email?: string;
    buyer_phone?: string;
    deliver_to?: string;
    bonus_ils?: number;
}

const STATUS: Record<string, { label: string; cls: string }> = {
    active:          { label: tx("פעיל"),           cls: "bg-success-soft text-success" },
    used:            { label: tx("נוצל"),           cls: "bg-surface-muted text-ink-muted" },
    canceled:        { label: tx("בוטל"),          cls: "bg-danger-soft text-danger" },
    expired:         { label: tx("פג תוקף"),        cls: "bg-warning-soft text-warning" },
    pending_payment: { label: tx("ממתין לתשלום"),  cls: "bg-warning-soft text-warning" },
};

type Tab = "gift" | "coupons";

export default function GiftCardsPage() {
    const [tab, setTab] = useState<Tab>("gift");
    const [studioId, setStudioId] = useState("");
    const [cards, setCards] = useState<GiftCard[]>([]);
    const [loading, setLoading] = useState(true);
    const [showCreate, setShowCreate] = useState(false);
    const [filterStatus, setFilterStatus] = useState("");
    const [selected, setSelected] = useState<GiftCard | null>(null);
    const [salesOn, setSalesOn] = useState(true);         // the owner's switch — Settings (app/services/service_switches.py)
    const [pageViews, setPageViews] = useState<{ last_7_days: number; last_30_days: number; total: number } | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (filterStatus) params.set("status", filterStatus);
            const data = await apiFetch<GiftCard[]>(`/api/gift-cards?${params}`);
            setCards(data);
        } finally { setLoading(false); }
    }, [filterStatus]);

    useEffect(() => { load(); }, [load]);

    useEffect(() => {
        apiFetch<{ last_7_days: number; last_30_days: number; total: number }>("/api/gift-cards/page-views")
            .then(setPageViews)
            .catch(() => {});
        apiFetch<{ studio_id: string }>("/api/auth/me").then(me => setStudioId(me.studio_id)).catch(() => {});
        apiFetch<{ gift_card_sales_enabled?: boolean }>("/api/studio/automation")
            .then(s => setSalesOn(s.gift_card_sales_enabled !== false)).catch(() => {});
        if (new URLSearchParams(window.location.search).get("tab") === "coupons") setTab("coupons");
    }, []);

    const openTab = (t: Tab) => {
        setTab(t);
        const u = new URL(window.location.href);
        if (t === "coupons") u.searchParams.set("tab", "coupons"); else u.searchParams.delete("tab");
        window.history.replaceState(null, "", u.toString());
    };
    const shopLink = studioId ? `${window.location.origin}/gift/${studioId}` : "";

    const cancel = async (id: string) => {
        if (!confirm(tx("לבטל כרטיס זה?"))) return;
        try {
            await apiFetch(`/api/gift-cards/${id}/cancel`, { method: "POST" });
            load();
            setSelected(null);
        } catch (e: unknown) { alert((e as Error).message); }
    };

    const deleteCard = async (id: string) => {
        if (!confirm(tx("למחוק את הכרטיס לצמיתות? הפעולה בלתי הפיכה ותמחק גם את היסטוריית המימושים שלו."))) return;
        try {
            await apiFetch(`/api/gift-cards/${id}`, { method: "DELETE" });
            load();
            setSelected(null);
        } catch (e: unknown) { alert((e as Error).message); }
    };

    const [cleaning, setCleaning] = useState(false);
    const cleanupOrphaned = async () => {
        setCleaning(true);
        try {
            const res = await apiFetch<{ deleted_invoices: number; deleted_pos_transactions: number }>(
                "/api/gift-cards/cleanup-orphaned-records", { method: "POST" }
            );
            alert(tx("נוקו: {0} קבלות, {1} רשומות הכנסה יתומות", { 0: res.deleted_invoices, 1: res.deleted_pos_transactions }));
        } catch (e: unknown) { alert((e as Error).message); }
        finally { setCleaning(false); }
    };

    const approvePayment = async (id: string, sendReceipt: boolean) => {
        if (!confirm(tx("לאשר שהתשלום התקבל ולשלוח את השובר?"))) return;
        try {
            await apiFetch(`/api/gift-cards/${id}/approve-payment`, {
                method: "POST",
                body: JSON.stringify({ send_receipt: sendReceipt }),
            });
            load();
            setSelected(null);
        } catch (e: unknown) { alert((e as Error).message); }
    };

    const totals = {
        issued: cards.reduce((s, c) => s + c.amount_ils, 0),
        balance: cards.filter(c => c.status === "active").reduce((s, c) => s + c.balance_ils, 0),
        used: cards.reduce((s, c) => s + c.used_ils, 0),
        pending: cards.filter(c => c.status === "pending_payment").length,
        active: cards.filter(c => c.status === "active").length,
    };

    return (
        <RequireAuth>
            <AppShell title={tx("גיפט קארד וקופונים")}>
                <div className="space-y-5 pb-12">

                    <div role="tablist" className="flex gap-2">
                        {([["gift", tx("גיפט קארד"), Gift], ["coupons", tx("קופונים"), Ticket]] as const).map(([id, label, Icon]) => (
                            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => openTab(id)}
                                className={`inline-flex items-center gap-2 min-h-11 px-5 rounded-control text-sm font-bold border transition-colors ${tab === id ? "bg-brand border-brand-text text-on-brand" : "bg-white border-line text-ink-muted hover:border-line-strong"}`}>
                                <Icon className="w-4 h-4" aria-hidden /> {label}
                            </button>
                        ))}
                    </div>

                    {tab === "coupons" ? <PlanLock module="coupons" feature={tx("קופונים")}><CouponsPanel /></PlanLock> : (<PlanLock module="gift_cards" feature={tx("גיפט קארד")}><>

                    {/* The link customers buy a gift card at */}
                    <section className="bg-white rounded-card border border-line/70 shadow-raised p-5 space-y-3">
                        <div>
                            <h3 className="flex items-center gap-2 text-base font-bold text-ink"><Link2 className="w-4.5 h-4.5 text-brand-text" aria-hidden />{tx("הקישור שלך למכירת גיפט קארד")}</h3>
                            <p className="text-sm text-ink-muted mt-1">{tx("שולחים ללקוחות, שמים באינסטגרם או מדפיסים כקוד QR — הלקוח בוחר סכום וקונה. כל רכישה מופיעה כאן למטה לאישור התשלום.")}</p>
                        </div>
                        {!salesOn ? (
                            <p className="text-sm text-warning bg-warning-soft rounded-control px-3 py-2">
                                {tx("מכירת גיפט קארד כבויה — דף הרכישה סגור. מפעילים בהגדרות, בכרטיס \"מכירת גיפט קארד\". כרטיסים שכבר נמכרו ממשיכים לעבוד.")}
                            </p>
                        ) : shopLink ? (
                            <ShareLink url={shopLink} whatsappText={tx("גיפט קארד — מתנה מושלמת, קונים כאן:")} printTitle={tx("גיפט קארד")} printLine={tx("סורקים וקונים מתנה")} />
                        ) : <div className="h-10 rounded-control bg-surface-muted animate-pulse" />}
                    </section>

                    {/* Summary strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                        {[
                            { label: tx("ממתינות לאישור"), value: totals.pending, icon: Hourglass, highlight: totals.pending > 0 },
                            { label: tx("כרטיסים פעילים"), value: totals.active, icon: Gift },
                            { label: tx("יתרה פתוחה"), value: `₪${totals.balance.toFixed(0)}`, icon: CreditCard },
                            { label: tx("סה״כ נוצל"), value: `₪${totals.used.toFixed(0)}`, icon: CircleCheck },
                            { label: tx("סה״כ הונפק"), value: `₪${totals.issued.toFixed(0)}`, icon: ChartColumn },
                        ].map(({ label, value, icon: Icon, highlight }) => (
                            <div key={label} className={`bg-white rounded-control border shadow-raised p-4 ${highlight ? "border-warning/25 ring-1 ring-warning/25" : "border-line"}`}>
                                <Icon className="h-5 w-5 mb-1 text-ink-subtle" aria-hidden />
                                <div className="text-xl font-black text-ink">{value}</div>
                                <div className="text-xs text-ink-subtle mt-0.5">{label}</div>
                            </div>
                        ))}
                    </div>

                    {pageViews && (
                        <div className="text-xs text-ink-subtle bg-white rounded-control border border-line px-4 py-2.5 flex flex-wrap gap-x-4 gap-y-1">
                            <span>{tx("ביקורים בדף הרכישה:")}</span>
                            <span className="font-bold text-ink-muted">{pageViews.last_7_days}{tx(" ב-7 ימים")}</span>
                            <span className="font-bold text-ink-muted">{pageViews.last_30_days}{tx(" ב-30 יום")}</span>
                            <span className="font-bold text-ink-muted">{pageViews.total}{tx(" סה״כ")}</span>
                        </div>
                    )}

                    {/* Toolbar */}
                    <div className="flex gap-2 flex-wrap items-center">
                        <button type="button" onClick={() => setShowCreate(true)}
                            className="bg-brand hover:bg-brand-hover text-on-brand font-bold text-sm px-4 py-2 rounded-control transition-colors">
                            {tx("+ גיפט קארד חדש")}
                        </button>
                        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                            className="text-sm border border-line rounded-control px-3 py-2 outline-none">
                            <option value="">{tx("כל הסטטוסים")}</option>
                            <option value="pending_payment">{tx("ממתין לתשלום")}</option>
                            <option value="active">{tx("פעיל")}</option>
                            <option value="used">{tx("נוצל")}</option>
                            <option value="canceled">{tx("בוטל")}</option>
                        </select>
                        <span className="text-xs text-ink-subtle ms-auto">{cards.length}{tx(" כרטיסים")}</span>
                        <button type="button" onClick={cleanupOrphaned} disabled={cleaning}
                            title={tx("מסיר קבלות/רשומות הכנסה שנשארו מכרטיסים שכבר נמחקו")}
                            className="text-xs text-ink-subtle hover:text-ink-muted disabled:opacity-50 underline">
                            {cleaning ? tx("מנקה...") : tx("נקה רשומות יתומות")}
                        </button>
                    </div>

                    {/* List */}
                    {loading ? (
                        <div className="flex justify-center py-16">
                            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-text" />
                        </div>
                    ) : cards.length === 0 ? (
                        <div className="text-center py-16 text-ink-subtle">
                            <Gift className="mb-3 mx-auto text-ink-subtle shrink-0 h-10 w-10" aria-hidden />
                            <div>{tx("אין גיפט קארד עדיין — שלחו את הקישור שלמעלה ללקוחות")}</div>
                        </div>
                    ) : (
                        <div className="bg-white rounded-card border border-line shadow-raised overflow-hidden">
                            <div className="overflow-x-auto">
                            <table className="min-w-[38rem] w-full text-start text-sm">
                                <thead>
                                    <tr className="bg-surface-muted text-ink-muted text-xs font-bold border-b">
                                        <th className="px-4 py-3">{tx("קוד")}</th>
                                        <th className="px-4 py-3">{tx("נמען")}</th>
                                        <th className="px-4 py-3 text-center">{tx("סכום")}</th>
                                        <th className="px-4 py-3 text-center">{tx("יתרה")}</th>
                                        <th className="px-4 py-3 text-center">{tx("סטטוס")}</th>
                                        <th className="px-4 py-3">{tx("תאריך")}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-line">
                                    {cards.map(c => {
                                        const st = c.is_expired ? STATUS.expired : STATUS[c.status] || STATUS.active;
                                        return (
                                            <tr key={c.id} onClick={() => setSelected(c)}
                                                className="hover:bg-surface-muted/60 cursor-pointer transition-colors">
                                                <td className="px-4 py-3">
                                                    <code className="text-xs font-bold text-brand-text bg-brand-soft px-2 py-0.5 rounded-control">{c.code}</code>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="font-semibold text-ink">{c.recipient_name}</div>
                                                    {c.recipient_email && <div className="text-xs text-ink-subtle">{c.recipient_email}</div>}
                                                </td>
                                                <td className="px-4 py-3 text-center font-bold">₪{c.amount_ils.toFixed(0)}</td>
                                                <td className="px-4 py-3 text-center">
                                                    <div className={`font-bold ${c.balance_ils > 0 ? "text-success" : "text-ink-subtle"}`}>
                                                        ₪{c.balance_ils.toFixed(0)}
                                                    </div>
                                                    {c.pct_used > 0 && (
                                                        <div className="w-full bg-surface-muted rounded-full h-1.5 mt-1">
                                                            <div className="bg-brand h-1.5 rounded-full" style={{ width: `${c.pct_used}%` }} />
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 text-center">
                                                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}</span>
                                                </td>
                                                <td className="px-4 py-3 text-xs text-ink-subtle">
                                                    {new Date(c.created_at).toLocaleDateString(intl())}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                            </div>
                        </div>
                    )}
                    </></PlanLock>)}
                </div>

                {showCreate && (
                    <CreateModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); load(); }} />
                )}
                {selected && (
                    <DetailModal
                        card={selected}
                        onClose={() => setSelected(null)}
                        onCancel={() => cancel(selected.id)}
                        onApprove={(sendReceipt) => approvePayment(selected.id, sendReceipt)}
                        onDelete={() => deleteCard(selected.id)}
                    />
                )}
            </AppShell>
        </RequireAuth>
    );
}

// ── Create Modal ──────────────────────────────────────────────────────────────

function CreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
    const [amount, setAmount] = useState("");
    const [recipientName, setRecipientName] = useState("");
    const [recipientEmail, setRecipientEmail] = useState("");
    const [recipientPhone, setRecipientPhone] = useState("");
    const [message, setMessage] = useState("");
    const [expiresAt, setExpiresAt] = useState("");
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [created, setCreated] = useState<{ code: string; amount_ils: number } | null>(null);

    const submit = async () => {
        const cents = Math.round(parseFloat(amount) * 100);
        if (!cents || cents < 100) { setErr(tx("סכום מינימלי ₪1")); return; }
        if (!recipientName.trim()) { setErr(tx("שם הנמען נדרש")); return; }
        setSaving(true); setErr(null);
        try {
            const card = await apiFetch<{ code: string; amount_ils: number }>("/api/gift-cards", {
                method: "POST",
                body: JSON.stringify({
                    amount_cents: cents,
                    recipient_name: recipientName.trim(),
                    recipient_email: recipientEmail.trim() || undefined,
                    recipient_phone: recipientPhone.trim() || undefined,
                    personal_message: message.trim() || undefined,
                    expires_at: expiresAt || undefined,
                }),
            });
            setCreated(card);
        } catch (e: unknown) { setErr((e as Error).message); }
        finally { setSaving(false); }
    };

    return (
        <div className="fixed inset-0 z-[60] bg-ink/50 flex items-end sm:items-center justify-center p-4">
            <div className="bg-white rounded-dialog w-full max-w-md shadow-overlay overflow-auto max-h-[95dvh]">
                <div className="p-6">
                    <div className="flex justify-between items-center mb-5">
                        <h2 className="text-lg font-black">{tx("גיפט קארד חדש")}</h2>
                        <button type="button" onClick={created ? onCreated : onClose}
                            className="text-ink-subtle hover:text-ink-muted text-xl font-bold">×</button>
                    </div>

                    {created ? (
                        <div className="text-center py-4">
                            <PartyPopper className="mb-4 mx-auto text-ink-subtle shrink-0 h-12 w-12" aria-hidden />
                            <h3 className="text-lg font-black mb-2">{tx("הכרטיס נוצר בהצלחה!")}</h3>
                            <div className="bg-brand-soft border-2 border-brand/25 rounded-card p-5 my-4">
                                <div className="text-xs text-brand-text uppercase tracking-widest mb-2">{tx("קוד המימוש")}</div>
                                <div className="text-3xl font-black text-brand-text tracking-widest font-mono">{created.code}</div>
                                <div className="text-ink-muted text-sm mt-2">{tx("שווי: ₪")}{created.amount_ils.toFixed(0)}</div>
                            </div>
                            {recipientEmail && (
                                <p className="text-sm text-success font-semibold">{tx("נשלח למייל ")}{recipientEmail}</p>
                            )}
                            <button type="button" onClick={onCreated}
                                className="mt-4 w-full bg-brand text-on-brand font-bold py-3 rounded-card">
                                {tx("סגור")}
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <div>
                                <label className={lbl}>{tx("סכום הכרטיס (₪) *")}</label>
                                <input value={amount} onChange={e => setAmount(e.target.value)} type="number"
                                    min="1" placeholder="200" className={inp} dir="ltr" />
                            </div>
                            <div>
                                <label className={lbl}>{tx("שם הנמען *")}</label>
                                <input value={recipientName} onChange={e => setRecipientName(e.target.value)}
                                    placeholder={tx("שם מלא")} className={inp} />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className={lbl}>{tx("אימייל (לשליחה)")}</label>
                                    <input value={recipientEmail} onChange={e => setRecipientEmail(e.target.value)}
                                        type="email" placeholder="email@..." className={inp} dir="ltr" />
                                </div>
                                <div>
                                    <label className={lbl}>{tx("טלפון")}</label>
                                    <input value={recipientPhone} onChange={e => setRecipientPhone(e.target.value)}
                                        type="tel" placeholder="050..." className={inp} dir="ltr" />
                                </div>
                            </div>
                            <div>
                                <label className={lbl}>{tx("הודעה אישית")}</label>
                                <textarea value={message} onChange={e => setMessage(e.target.value)}
                                    rows={2} placeholder={tx("ברכה לנמען...")} className={inp + " resize-none"} />
                            </div>
                            <div>
                                <label className={lbl}>{tx("תוקף עד (אופציונלי)")}</label>
                                <PickerBox type="date" label={tx("תוקף")} value={expiresAt} onChange={v => setExpiresAt(v)} className={cn(inp, "text-start")} />
                            </div>
                            {err && <p className="text-danger text-sm">{err}</p>}
                            <button type="button" onClick={submit} disabled={saving}
                                className="w-full bg-brand hover:bg-brand-hover disabled:opacity-60 text-on-brand font-bold py-3 rounded-card transition-colors mt-2">
                                {saving ? tx("יוצר...") : tx("צור גיפט קארד")}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// ── Detail Modal ──────────────────────────────────────────────────────────────

function DetailModal({ card, onClose, onCancel, onApprove, onDelete }: { card: GiftCard; onClose: () => void; onCancel: () => void; onApprove: (sendReceipt: boolean) => void; onDelete: () => void }) {
    const st = card.is_expired ? STATUS.expired : STATUS[card.status] || STATUS.active;
    const isPending = card.status === "pending_payment";
    const canCancel = (card.status === "active" && !card.is_expired) || isPending;
    const [sendReceipt, setSendReceipt] = useState(true);

    return (
        <div className="fixed inset-0 z-[60] bg-ink/50 flex items-end sm:items-center justify-center p-4">
            <div className="bg-white rounded-dialog w-full max-w-sm shadow-overlay overflow-auto max-h-[92dvh]">
                <div className="p-6">
                    <div className="flex justify-between items-center mb-4">
                        <h2 className="text-base font-black">{tx("פרטי כרטיס")}</h2>
                        <button type="button" onClick={onClose} className="text-ink-subtle text-xl font-bold">×</button>
                    </div>

                    <div className="bg-brand-soft border border-brand/25 rounded-card p-4 text-center mb-4">
                        <code className="text-xl font-black text-brand-text tracking-widest">{card.code}</code>
                        <div className="flex justify-center gap-2 mt-2">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}</span>
                        </div>
                    </div>

                    <div className="space-y-2 text-sm mb-4">
                        <Row label={tx("נמען")} value={card.recipient_name} />
                        {card.recipient_email && <Row label={tx("אימייל")} value={card.recipient_email} />}
                        {card.recipient_phone && <Row label={tx("טלפון")} value={card.recipient_phone} />}
                        <Row label={tx("סכום מקורי")} value={`₪${card.amount_ils.toFixed(0)}`} />
                        {!!card.bonus_ils && card.bonus_ils > 0 && (
                            <Row label={tx("כולל בונוס")} value={`₪${card.bonus_ils.toFixed(0)}`} />
                        )}
                        <Row label={tx("יתרה")} value={`₪${card.balance_ils.toFixed(0)}`} bold />
                        <Row label={tx("נוצל")} value={`₪${card.used_ils.toFixed(0)}`} />
                        {card.expires_at && <Row label={tx("תוקף")} value={new Date(card.expires_at).toLocaleDateString(intl())} />}
                        <Row label={tx("הונפק")} value={new Date(card.created_at).toLocaleDateString(intl())} />
                    </div>

                    {card.personal_message && (
                        <div className="bg-surface-muted rounded-control p-3 text-sm text-ink-muted italic mb-4">
                            "{card.personal_message}"
                        </div>
                    )}

                    {isPending && (
                        <div className="bg-warning-soft border border-warning/25 rounded-control p-3 mb-4 space-y-2 text-sm">
                            <div className="font-bold text-warning mb-1">{tx("פרטי הקונה — הזמנה מהחנות הציבורית")}</div>
                            {card.buyer_name && <Row label={tx("שם הקונה")} value={card.buyer_name} />}
                            {card.buyer_phone && <Row label={tx("טלפון הקונה")} value={card.buyer_phone} />}
                            {card.buyer_email && <Row label={tx("אימייל הקונה")} value={card.buyer_email} />}
                            <Row label={tx("השובר יישלח אל")} value={card.deliver_to === "recipient" ? tx("הנמען/ת ישירות") : tx("הקונה")} bold />
                        </div>
                    )}

                    {isPending && (
                        <>
                            <button
                                type="button"
                                onClick={() => setSendReceipt(v => !v)}
                                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-control border transition-colors mb-2 ${sendReceipt ? "bg-brand-soft border-brand/25" : "bg-surface-muted border-line"}`}
                            >
                                <span className={`text-xs font-bold ${sendReceipt ? "text-brand-text" : "text-ink-muted"}`}>
                                    {sendReceipt ? tx("שלח קבלה ללקוח") : tx("לא לשלוח קבלה ללקוח")}
                                </span>
                                <Switch as="span" size="sm" checked={sendReceipt} onColor="bg-brand" />
                            </button>
                            <button type="button" onClick={() => onApprove(sendReceipt)}
                                className="w-full bg-success hover:bg-success/90 text-white font-bold py-2.5 rounded-control text-sm transition-colors mb-2">
                                {tx("אשר תשלום ושלח שובר")}
                            </button>
                        </>
                    )}

                    {canCancel && (
                        <button type="button" onClick={onCancel}
                            className="w-full bg-danger-soft hover:bg-danger/15 text-danger font-bold py-2.5 rounded-control text-sm transition-colors mb-2">
                            {isPending ? tx("דחה/בטל הזמנה") : tx("ביטול כרטיס")}
                        </button>
                    )}

                    <button type="button" onClick={onDelete}
                        className="w-full text-danger hover:text-danger font-semibold py-2 rounded-control text-xs transition-colors">
                        {tx("מחק לצמיתות (לניקוי בדיקות)")}
                    </button>
                </div>
            </div>
        </div>
    );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
    return (
        <div className="flex justify-between">
            <span className="text-ink-subtle">{label}</span>
            <span className={bold ? "font-bold text-success" : "text-ink"}>{value}</span>
        </div>
    );
}

const lbl = "block text-xs font-semibold text-ink-muted mb-1";
const inp = "w-full border border-line rounded-control px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-text";
