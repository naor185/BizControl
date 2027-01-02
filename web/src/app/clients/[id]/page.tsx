"use client";
import BirthDateBox from "@/components/ui/birth-date-box";
import ClientPrizes from "@/components/lucky/ClientPrizes";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/lib/toast";

import { useEffect, useState, useCallback } from "react";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import ClientAvatar from "@/components/ClientAvatar";
import HealthDeclarations from "@/components/health/HealthDeclarations";
import { Camera, CircleCheck, CircleX, CreditCard, Mail, MessageCircle, PartyPopper, Smartphone, Star } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { isWorker } from "@/lib/workerPerms";
import { formatCurrency } from "@/lib/format";

type Invoice = {
    id: string;
    doc_type: string;
    doc_type_label: string;
    doc_number: number;
    status: string;
    total_ils: number;
    issued_at: string;
};

type Payment = {
    id: string;
    amount_cents: number;
    currency: string;
    type: string;
    method: string;
    status: string;
    notes?: string | null;
    appointment_id?: string | null;
    created_at: string;
    receipt_id?: string | null;
};

type ClientBasic = {
    id: string;
    full_name: string;
    profile_avatar_version?: string | null;
    is_walk_in?: boolean;
    phone?: string | null;
    email?: string | null;
    notes?: string | null;
    receives_marketing?: boolean;
    is_club_member?: boolean;
    birth_date?: string | null;
    created_at: string;
};

type LedgerItem = {
    id: string;
    delta_points: number;
    reason: string | null;
    created_at: string;
};

type MessageItem = {
    id: string;
    channel: string;
    to_phone: string;
    body: string;
    status: string;
    last_error?: string | null;
    attempts?: number;
    created_at: string;
};

type ClientProfile = {
    client: ClientBasic;
    points_balance: number;
    ledger: LedgerItem[];
    messages: MessageItem[];
    total_paid_cents: number;
    total_refund_cents: number;
    net_paid_cents: number;
    total_appointments_cents: number;
    remaining_balance_cents: number;
};

type ClientPhoto = {
    id: string;
    photo_url: string;
    caption: string | null;
    appointment_id: string | null;
    created_at: string;
};

type Appointment = {
    id: string;
    title: string;
    starts_at: string;
    ends_at: string;
    status: string;
    artist_name?: string | null;
    total_price_cents: number;
    deposit_amount_cents: number;
};

import { useParams } from "next/navigation";

import { tx, intl } from "@/lib/i18n";
export default function ClientProfilePage() {
    const params = useParams();
    const id = params?.id as string;

    const [profile, setProfile] = useState<ClientProfile | null>(null);
    const [appointments, setAppointments] = useState<Appointment[]>([]);
    const [payments, setPayments] = useState<Payment[]>([]);
    const [err, setErr] = useState<string | null>(null);
    const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
    const [selectedApptId, setSelectedApptId] = useState<string>("");
    const [paymentAmount, setPaymentAmount] = useState<string>("");
    const [paymentMethod, setPaymentMethod] = useState<string>("cash");
    const [paymentType, setPaymentType] = useState<string>("payment");
    const [paymentNotes, setPaymentNotes] = useState<string>("");
    const [pointsRedeemed, setPointsRedeemed] = useState<string>("0");
    const [couponCode, setCouponCode] = useState<string>("");
    const [couponResult, setCouponResult] = useState<{ valid: boolean; discount_percent: number; message: string } | null>(null);
    const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
    const [isSavingPayment, setIsSavingPayment] = useState(false);
    const [isApptModalOpen, setIsApptModalOpen] = useState(false);
    const [editingPoints, setEditingPoints] = useState(false);
    const [pointsInput, setPointsInput] = useState("");
    const [editingInfo, setEditingInfo] = useState(false);
    const [editName, setEditName] = useState("");
    const [editPhone, setEditPhone] = useState("");
    const [editEmail, setEditEmail] = useState("");
    const [editBirthDate, setEditBirthDate] = useState("");
    const [editNotes, setEditNotes] = useState("");
    const [isSavingInfo, setIsSavingInfo] = useState(false);
    const [joiningClub, setJoiningClub] = useState(false);
    const [showJoinForm, setShowJoinForm] = useState(false);
    const [joinName, setJoinName] = useState("");
    const [joinPhone, setJoinPhone] = useState("");
    const [joinBirthDate, setJoinBirthDate] = useState("");
    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [creatingInvoiceFor, setCreatingInvoiceFor] = useState<string | null>(null);
    const [photos, setPhotos] = useState<ClientPhoto[]>([]);
    const [uploadingPhoto, setUploadingPhoto] = useState(false);
    const [changingAvatar, setChangingAvatar] = useState(false);
    const updateAvatar = async (file?: File) => {
        if (!id || changingAvatar) return;
        setChangingAvatar(true);
        try {
            const data = new FormData();
            if (file) data.append("file", file);
            const result = await apiFetch<{ profile_avatar_version: string | null }>(`/api/clients/${id}/avatar`,
                file ? { method: "POST", body: data } : { method: "DELETE" });
            setProfile(p => p ? { ...p, client: { ...p.client, profile_avatar_version: result.profile_avatar_version } } : p);
            toast.success(tx(file ? "תמונת הפרופיל נשמרה" : "תמונת הפרופיל הוסרה"));
        } catch (e: any) { toast.error(e?.message || tx("שגיאה בשינוי תמונת הפרופיל")); }
        finally { setChangingAvatar(false); }
    };

    const loadInvoices = useCallback(async () => {
        if (!id) return;
        try {
            const data = await apiFetch<{ items: Invoice[] }>(`/api/invoices?client_id=${id}&limit=20`);
            setInvoices(data.items);
        } catch { /* silent */ }
    }, [id]);

    const loadPhotos = useCallback(async () => {
        if (!id) return;
        try {
            setPhotos(await apiFetch<ClientPhoto[]>(`/api/clients/${id}/photos`));
        } catch { /* silent */ }
    }, [id]);

    const uploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !id) return;
        setUploadingPhoto(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const { getToken } = await import("@/lib/api");
            const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
            const res = await fetch(`${API_BASE}/api/clients/${id}/photos`, {
                method: "POST",
                headers: { Authorization: `Bearer ${getToken()}` },
                body: fd,
            });
            if (!res.ok) throw new Error(await res.text());
            const photo = await res.json();
            setPhotos(p => [photo, ...p]);
        } catch (err: any) {
            toast.error(err.message || tx("שגיאה בהעלאת תמונה"));
        } finally {
            setUploadingPhoto(false);
            e.target.value = "";
        }
    };

    const deletePhoto = async (photoId: string) => {
        if (!id) return;
        try {
            await apiFetch(`/api/clients/${id}/photos/${photoId}`, { method: "DELETE" });
            setPhotos(p => p.filter(x => x.id !== photoId));
        } catch (err: any) {
            toast.error(err.message || tx("שגיאה במחיקת תמונה"));
        }
    };

    const loadData = async () => {
        if (!id) return;
        try {
            setErr(null);
            const [profData, apptsData, paymentsData] = await Promise.all([
                apiFetch<ClientProfile>(`/api/clients/${id}/profile`, { method: "GET" }),
                apiFetch<Appointment[]>(`/api/appointments?client_id=${id}`, { method: "GET" }),
                // the payments list is the management's — a worker the owner opened clients to sees the card without it
                isWorker()
                    ? apiFetch<Payment[]>(`/api/payments?client_id=${id}`, { method: "GET" }).catch(() => [] as Payment[])
                    : apiFetch<Payment[]>(`/api/payments?client_id=${id}`, { method: "GET" }),
            ]);
            setProfile(profData);
            setAppointments(apptsData);
            setPayments(paymentsData);
        } catch (e: any) {
            setErr(e?.message || tx("שגיאה בטעינת פרופיל לקוח"));
        }
    };

    useEffect(() => {
        loadData();
        loadInvoices();
        loadPhotos();
    }, [id]);

    const handleSavePayment = async () => {
        if (!selectedApptId || !paymentAmount) {
            toast.error(tx("יש להזין סכום ולבחור תור"));
            return;
        }
        try {
            setIsSavingPayment(true);
            await apiFetch("/api/payments", {
                method: "POST",
                body: JSON.stringify({
                    appointment_id: selectedApptId,
                    client_id: id,
                    amount_cents: Math.round(parseFloat(paymentAmount || "0") * 100),
                    points_redeemed: parseInt(pointsRedeemed || "0", 10),
                    currency: "ILS",
                    type: paymentType,
                    method: paymentMethod,
                    status: "paid",
                    notes: paymentNotes,
                    coupon_code: couponResult?.valid ? couponCode.trim().toUpperCase() : null,
                })
            });
            setIsPaymentModalOpen(false);
            setPaymentAmount("");
            setPointsRedeemed("0");
            setPaymentNotes("");
            setCouponCode("");
            setCouponResult(null);
            loadData();
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה בשמירת תשלום"));
        } finally {
            setIsSavingPayment(false);
        }
    };

    const handleDeleteAppt = async (apptId: string) => {
        if (!confirm(tx("האם אתה בטוח שברצונך למחוק תור זה? הפעולה אינה הפיכה."))) return;
        try {
            await apiFetch(`/api/appointments/${apptId}?hard_delete=true`, { method: "DELETE" });
            loadData();
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה במחיקת התור"));
        }
    };


    const startEditInfo = () => {
        if (!profile) return;
        setEditName(profile.client.full_name);
        setEditPhone(profile.client.phone || "");
        setEditEmail(profile.client.email || "");
        setEditBirthDate(profile.client.birth_date || "");
        setEditNotes(profile.client.notes || "");
        setEditingInfo(true);
    };

    const handleSaveInfo = async () => {
        setIsSavingInfo(true);
        try {
            await apiFetch(`/api/clients/${id}`, {
                method: "PATCH",
                body: JSON.stringify({
                    full_name: editName.trim(),
                    phone: editPhone.trim() || null,
                    email: editEmail.trim() || null,
                    birth_date: editBirthDate || null,
                    notes: editNotes.trim() || null,
                }),
            });
            setEditingInfo(false);
            loadData();
            toast.success(tx("פרטי הלקוח עודכנו"));
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה בשמירה"));
        } finally {
            setIsSavingInfo(false);
        }
    };

    const handleSavePoints = async () => {
        const pts = parseInt(pointsInput, 10);
        if (isNaN(pts) || pts < 0) return;
        try {
            await apiFetch(`/api/clients/${id}`, {
                method: "PATCH",
                body: JSON.stringify({ loyalty_points: pts }),
            });
            await loadData();
            setEditingPoints(false);
        } catch (e: unknown) {
            toast.error((e as Error)?.message || tx("שגיאה בעדכון נקודות"));
        }
    };

    const [sendingPointsBalance, setSendingPointsBalance] = useState(false);
    const [sendingAppInvite, setSendingAppInvite] = useState(false);

    // the invitation to the BizFind app, now (app/services/app_invite.py) — the server says why not, if it won't
    const handleSendAppInvite = async () => {
        setSendingAppInvite(true);
        try {
            await apiFetch(`/api/clients/${id}/app-invite`, { method: "POST" });
            toast.success(tx("ההזמנה לאפליקציה נשלחה"));
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה בשליחה"));
        } finally {
            setSendingAppInvite(false);
        }
    };

    const handleSendPointsBalance = async () => {
        setSendingPointsBalance(true);
        try {
            await apiFetch(`/api/clients/${id}/send-points-balance`, { method: "POST" });
            toast.success(tx("הודעת יתרת נקודות נשלחה!"));
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה בשליחה"));
        } finally {
            setSendingPointsBalance(false);
        }
    };

    const handleValidateCoupon = async () => {
        if (!couponCode.trim()) return;
        try {
            setIsValidatingCoupon(true);
            const result = await apiFetch<{ valid: boolean; discount_percent: number; message: string }>("/api/coupons/validate", {
                method: "POST",
                body: JSON.stringify({ client_id: id, code: couponCode.trim().toUpperCase() }),
            });
            setCouponResult(result);
        } catch {
            setCouponResult({ valid: false, discount_percent: 0, message: tx("שגיאה בבדיקת הקופון") });
        } finally {
            setIsValidatingCoupon(false);
        }
    };

    const handleToggleMarketing = async () => {
        if (!profile) return;
        const newVal = !profile.client.receives_marketing;
        // Turning it back on overrides the client's own "no" — only when the client agreed.
        if (newVal && !window.confirm(tx("להחזיר את הלקוח/ה לקבלת הודעות שיווקיות?\nעשה/י זאת רק אם הלקוח/ה אישר/ה."))) return;
        try {
            await apiFetch(`/api/clients/${id}`, {
                method: "PATCH",
                body: JSON.stringify({ receives_marketing: newVal }),
            });
            loadData();
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה בעדכון הגדרות הודעות"));
        }
    };

    const triggerJoinClub = async () => {
        setJoiningClub(true);
        try {
            await apiFetch("/api/studio/automation/trigger-welcome", {
                method: "POST",
                body: JSON.stringify({ client_id: id }),
            });
            toast.success(tx("הלקוח הצטרף למועדון בהצלחה!"));
            setShowJoinForm(false);
            loadData();
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה בהצטרפות למועדון"));
        } finally {
            setJoiningClub(false);
        }
    };

    const handleJoinClub = () => {
        if (!profile) return;
        const hasName = profile.client.full_name?.trim();
        const hasPhone = profile.client.phone?.trim();
        const hasBirthDate = profile.client.birth_date;
        // Birth date is required at join time, not just name/phone — without
        // it the birthday coupon/automation system has nothing to trigger on
        // for this client, ever (this was the exact root cause of an earlier
        // "birthday messages not sending" investigation this session).
        if (hasName && hasPhone && hasBirthDate) {
            triggerJoinClub();
        } else {
            setJoinName(profile.client.full_name || "");
            setJoinPhone(profile.client.phone || "");
            setJoinBirthDate(profile.client.birth_date || "");
            setShowJoinForm(true);
        }
    };

    const handleJoinSubmit = async () => {
        if (!joinName.trim() || !joinPhone.trim() || !joinBirthDate) {
            toast.error(tx("שם, טלפון ותאריך לידה הם שדות חובה להצטרפות למועדון"));
            return;
        }
        setJoiningClub(true);
        try {
            await apiFetch(`/api/clients/${id}`, {
                method: "PATCH",
                body: JSON.stringify({ full_name: joinName.trim(), phone: joinPhone.trim(), birth_date: joinBirthDate }),
            });
            await triggerJoinClub();
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה בשמירת פרטים"));
            setJoiningClub(false);
        }
    };

    return (
        <RequireAuth>
            <AppShell title={tx("פרופיל CRM לקוח")}>
                {err && (
                    <div className="text-sm text-danger bg-danger-soft border border-danger/25 rounded-control p-3">
                        {err}
                    </div>
                )}

                {!err && !profile && <div className="text-sm text-ink-muted">{tx("טוען נתונים מה-CRM...")}</div>}

                {profile && (
                    <div className="grid gap-6 lg:grid-cols-3">
                        {/* Right Column: Profile Info & Stats */}
                        <div className="lg:col-span-1 space-y-6">
                            <div className="rounded-control border bg-white p-5 shadow-raised">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center min-w-0 gap-3">
                                        <ClientAvatar clientId={profile.client.id} version={profile.client.profile_avatar_version}
                                            name={profile.client.full_name} className="size-14 flex text-lg" />
                                        <div className="min-w-0">
                                            <div className="text-xl font-bold break-words">{profile.client.full_name || tx("לקוח ללא שם")}</div>
                                            <div className="text-xs text-ink-subtle mt-1">
                                                {tx("לקוח/ה מאז:")} {new Date(profile.client.created_at).toLocaleDateString(intl())}
                                            </div>
                                        </div>
                                    </div>
                                    {!editingInfo && (
                                        <button onClick={startEditInfo} className="text-xs text-brand-text border border-brand/25 rounded-control px-3 py-1 hover:bg-brand-soft shrink-0">
                                            {tx("עריכה")}
                                        </button>
                                    )}
                                </div>

                                {!profile.client.is_walk_in && (
                                    <div className="flex items-center gap-3 mt-3 text-xs">
                                        <label className={`inline-flex items-center gap-1.5 cursor-pointer text-brand-text rounded-control focus-within:ring-2 focus-within:ring-brand ${changingAvatar ? "opacity-50 pointer-events-none" : ""}`}>
                                            <Camera className="size-4" aria-hidden />
                                            {tx(profile.client.profile_avatar_version ? "החלפת תמונת פרופיל" : "העלאת תמונת פרופיל")}
                                            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only"
                                                disabled={changingAvatar} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void updateAvatar(f); }} />
                                        </label>
                                        {profile.client.profile_avatar_version && (
                                            <button type="button" disabled={changingAvatar} className="text-ink-muted underline disabled:opacity-50"
                                                onClick={() => void updateAvatar()}>{tx("הסרת תמונה")}</button>
                                        )}
                                    </div>
                                )}
                                {editingInfo ? (
                                    <div className="mt-4 space-y-3 text-sm">
                                        <div className="flex flex-col gap-1">
                                            <label className="text-xs text-ink-muted">{tx("שם מלא")}</label>
                                            <input value={editName} onChange={e => setEditName(e.target.value)} className="border rounded-control px-3 py-2 text-sm" />
                                        </div>
                                        <div className="flex flex-col gap-1">
                                            <label className="text-xs text-ink-muted">{tx("טלפון")}</label>
                                            <input value={editPhone} onChange={e => setEditPhone(e.target.value)} className="border rounded-control px-3 py-2 text-sm" dir="ltr" type="tel" />
                                        </div>
                                        <div className="flex flex-col gap-1">
                                            <label className="text-xs text-ink-muted">{tx("אימייל")}</label>
                                            <input value={editEmail} onChange={e => setEditEmail(e.target.value)} className="border rounded-control px-3 py-2 text-sm" dir="ltr" type="email" />
                                        </div>
                                        <div className="flex flex-col gap-1">
                                            <label className="text-xs text-ink-muted">{tx("תאריך לידה")}</label>
                                            <BirthDateBox label={tx("תאריך לידה")} value={editBirthDate} onChange={setEditBirthDate} className="border rounded-control px-2 py-2 text-sm bg-white" />
                                        </div>
                                        <div className="flex flex-col gap-1">
                                            <label className="text-xs text-ink-muted">{tx("הערות פנימיות")}</label>
                                            <textarea value={editNotes} onChange={e => setEditNotes(e.target.value)} rows={3} className="border rounded-control px-3 py-2 text-sm resize-none" />
                                        </div>
                                        <div className="flex gap-2 pt-1">
                                            <button onClick={handleSaveInfo} disabled={isSavingInfo} className="flex-1 bg-brand text-on-brand rounded-control py-2 text-sm font-medium hover:bg-brand-hover disabled:opacity-50">
                                                {isSavingInfo ? tx("שומר...") : tx("שמור")}
                                            </button>
                                            <button onClick={() => setEditingInfo(false)} className="flex-1 border rounded-control py-2 text-sm text-ink-muted hover:bg-surface-muted">
                                                {tx("ביטול")}
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="mt-5 space-y-3 text-sm">
                                        <div className="flex flex-col">
                                            <span className="text-ink-muted text-xs">{tx("טלפון")}</span>
                                            <span className="font-medium" dir="ltr">{profile.client.phone || tx("לא הוזן")}</span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-ink-muted text-xs">{tx("אימייל")}</span>
                                            <span className="font-medium" dir="ltr">{profile.client.email || tx("לא הוזן")}</span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-ink-muted text-xs">{tx("תאריך לידה")}</span>
                                            <span className="font-medium tabular-nums">
                                                {profile.client.birth_date
                                                    ? new Date(`${profile.client.birth_date}T12:00:00`).toLocaleDateString(intl(), { day: "2-digit", month: "2-digit", year: "numeric" })
                                                    : tx("לא הוזן")}
                                            </span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-ink-muted text-xs">{tx("הערות פנימיות")}</span>
                                            <span className="font-medium">{profile.client.notes || tx("אין הערות")}</span>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="min-w-0 rounded-control border bg-success-soft p-4 border-success/25">
                                    <div className="text-xs text-success font-medium">{tx("יתרה לתשלום")}</div>
                                    <div className="text-xl sm:text-2xl font-black mt-1 text-danger tabular-nums break-words" dir="ltr">
                                        {formatCurrency((profile.remaining_balance_cents || 0) / 100)}
                                    </div>
                                </div>
                                <div className="min-w-0 rounded-control border bg-brand-soft p-4 border-brand/25">
                                    <div className="text-xs text-brand-text font-medium">{tx("סה\"כ שולם נטו")}</div>
                                    <div className="text-xl sm:text-2xl font-black mt-1 text-success tabular-nums break-words" dir="ltr">
                                        {formatCurrency((profile.net_paid_cents || 0) / 100)}
                                    </div>
                                </div>
                                {profile.client.is_club_member && (
                                <div className="rounded-control border bg-surface-muted p-4 shadow-raised border-line">
                                    <div className="flex items-center justify-between">
                                        <div className="text-xs text-ink-muted font-medium">{tx("נקודות במועדון")}</div>
                                        <button
                                            onClick={() => { setPointsInput(String(profile.points_balance)); setEditingPoints(true); }}
                                            className="text-[10px] text-brand-text hover:underline font-semibold"
                                        >{tx("ערוך")}</button>
                                    </div>
                                    {editingPoints ? (
                                        <div className="flex items-center gap-1 mt-1">
                                            <input
                                                type="number"
                                                min="0"
                                                value={pointsInput}
                                                onChange={e => setPointsInput(e.target.value)}
                                                className="w-20 border border-brand/25 rounded-control px-2 py-1 text-lg font-bold outline-none focus:ring-2 focus:ring-brand-text"
                                                autoFocus
                                                onKeyDown={e => { if (e.key === "Enter") handleSavePoints(); if (e.key === "Escape") setEditingPoints(false); }}
                                            />
                                            <button onClick={handleSavePoints} className="text-xs bg-brand text-on-brand px-2 py-1 rounded-control font-bold">{tx("שמור")}</button>
                                            <button onClick={() => setEditingPoints(false)} className="text-xs text-ink-subtle hover:text-ink-muted px-1">{tx("ביטול")}</button>
                                        </div>
                                    ) : (
                                        <div className="text-2xl font-bold mt-1 text-ink">{profile.points_balance}</div>
                                    )}
                                </div>
                                )}
                                <div className="rounded-control border bg-surface-muted p-4 shadow-raised border-line">
                                    <div className="text-xs text-ink-muted font-medium">{tx("סה\"כ ביקורים")}</div>
                                    <div className="text-2xl font-bold mt-1 text-ink">
                                        {appointments.filter(a => a.status === 'completed' || a.status === 'done').length}
                                    </div>
                                </div>
                            </div>

                            {/* Lucky Club — what the client won, its code and until when */}
                            <ClientPrizes clientId={id} />

                            {/* Health declarations — signed on an appointment, or from here */}
                            <HealthDeclarations clientId={id} boxClassName="rounded-control border bg-white p-4 shadow-raised" />

                            <button
                                onClick={() => {
                                    setIsPaymentModalOpen(true);
                                    if (appointments.length > 0) setSelectedApptId(appointments[0].id);
                                }}
                                className="w-full py-4 bg-success hover:bg-success/90 text-white font-bold rounded-card shadow-raised transition-all flex items-center justify-center gap-2"
                            >
                                <CreditCard className="h-5 w-5" aria-hidden />
                                {tx("הקלטת תשלום חדש")}
                            </button>

                            {/* Join Club */}
                            {!profile.client.is_club_member && !showJoinForm && (
                                <button
                                    onClick={handleJoinClub}
                                    disabled={joiningClub}
                                    className="w-full py-4 bg-brand hover:bg-brand-hover text-on-brand font-bold rounded-card shadow-raised transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                                >
                                    <PartyPopper className="h-5 w-5" aria-hidden />
                                    {joiningClub ? tx("מצרף...") : tx("הצטרף למועדון")}
                                </button>
                            )}

                            {/* Join form — when name/phone/birth date missing */}
                            {showJoinForm && (
                                <div className="bg-brand-soft border-2 border-brand/25 rounded-card p-4 space-y-3">
                                    <div className="font-bold text-brand-text text-sm">{tx("השלמת פרטים להצטרפות למועדון")}</div>
                                    <div className="space-y-2">
                                        <input
                                            type="text"
                                            placeholder={tx("שם מלא *")}
                                            value={joinName}
                                            onChange={e => setJoinName(e.target.value)}
                                            className="w-full border border-brand/25 bg-white rounded-control px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-text"
                                        />
                                        <input
                                            type="tel"
                                            placeholder={tx("טלפון *")}
                                            value={joinPhone}
                                            onChange={e => setJoinPhone(e.target.value)}
                                            className="w-full border border-brand/25 bg-white rounded-control px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-text"
                                            dir="ltr"
                                        />
                                        <div>
                                            <label className="block text-xs text-brand-text mb-1">{tx("תאריך לידה * (נדרש לצורך הטבת יום הולדת)")}</label>
                                            <BirthDateBox label={tx("תאריך לידה")} value={joinBirthDate} onChange={v => setJoinBirthDate(v)} className="border border-brand/25 bg-white rounded-control px-2 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-text text-start" />
                                        </div>
                                    </div>
                                    <div className="flex gap-2">
                                        <button
                                            onClick={handleJoinSubmit}
                                            disabled={joiningClub}
                                            className="flex-1 py-2.5 bg-brand text-on-brand text-sm font-bold rounded-control hover:bg-brand-hover disabled:opacity-50 transition"
                                        >
                                            {joiningClub ? tx("מצרף...") : tx("אשר הצטרפות")}
                                        </button>
                                        <button
                                            onClick={() => setShowJoinForm(false)}
                                            className="px-4 py-2.5 text-sm text-ink-muted border border-line rounded-control hover:bg-surface-muted transition"
                                        >
                                            {tx("ביטול")}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {profile.client.is_club_member && (
                                <div className="text-center text-sm text-brand-text font-semibold bg-brand-soft border border-brand/25 rounded-card py-3">
                                    {tx("חבר/ת מועדון פעיל/ה")}
                                </div>
                            )}

                            {profile.client.is_club_member && profile.client.phone && (
                                <button
                                    type="button"
                                    onClick={handleSendPointsBalance}
                                    disabled={sendingPointsBalance}
                                    className="w-full py-3 bg-warning hover:bg-warning/90 disabled:opacity-50 text-white font-bold rounded-card shadow-raised transition-all flex items-center justify-center gap-2 text-sm"
                                >
                                    <Star className="h-4 w-4" aria-hidden />
                                    {sendingPointsBalance ? tx("שולח...") : tx("שלח יתרת נקודות בוואטסאפ")}
                                </button>
                            )}

                            {profile.client.phone && (
                                <button
                                    type="button"
                                    onClick={handleSendAppInvite}
                                    disabled={sendingAppInvite}
                                    className="w-full py-3 bg-white hover:bg-surface-muted disabled:opacity-50 text-ink font-bold rounded-card border border-line transition-all flex items-center justify-center gap-2 text-sm"
                                >
                                    <Smartphone className="w-4 h-4" aria-hidden />
                                    {sendingAppInvite ? tx("שולח...") : tx("שלח הזמנה לאפליקציה")}
                                </button>
                            )}
                        </div>

                        {/* Left Column: History (Appts, Messages, Points) */}
                        <div className="lg:col-span-2 space-y-6">

                            {/* Appointments */}
                            <div className="rounded-control border bg-white p-5 shadow-raised">
                                <div className="flex justify-between items-center mb-4 border-b pb-2">
                                    <h3 className="text-lg font-semibold">{tx("היסטוריית תורים")}</h3>
                                    <button
                                        onClick={() => setIsApptModalOpen(true)}
                                        className="text-sm text-success hover:text-success font-bold bg-success-soft px-3 py-1.5 rounded-control transition-colors"
                                    >
                                        {tx("הצג הכל")}
                                    </button>
                                </div>
                                <div className="text-sm text-ink-muted">
                                    {appointments.length} {tx("תורים מתועדים במערכת. לחץ על הכפתור כדי לראות את כולם.")}
                                </div>
                            </div>

                            {/* Payments */}
                            <div className="rounded-control border bg-white p-5 shadow-raised">
                                <div className="flex justify-between items-center mb-4 border-b pb-2">
                                    <h3 className="text-lg font-semibold">{tx("היסטוריית תשלומים")}</h3>
                                </div>
                                {payments.length === 0 ? (
                                    <div className="text-sm text-ink-muted">{tx("אין תשלומים רשומים.")}</div>
                                ) : (
                                    <div className="space-y-2">
                                        {payments.map((p: Payment) => {
                                            const typeLabel = p.type === "payment" ? tx("תשלום") : p.type === "deposit" ? tx("מקדמה") : tx("זיכוי");
                                            const methodLabel: Record<string, string> = { cash: tx("מזומן"), credit_card: tx("אשראי"), bit: "Bit", paybox: "Paybox", bank_transfer: tx("העברה"), other: tx("אחר") };
                                            return (
                                                <div key={p.id} className="flex items-center justify-between p-3 rounded-control border border-line bg-surface-muted text-sm">
                                                    <div>
                                                        <span className="font-bold text-ink">{(p.amount_cents / 100).toLocaleString(intl(), { style: "currency", currency: "ILS" })}</span>
                                                        <span className="text-ink-muted ms-2">{typeLabel} · {methodLabel[p.method] || p.method}</span>
                                                        {p.notes && <div className="text-xs text-ink-subtle">{p.notes}</div>}
                                                        <div className="text-[10px] text-ink-subtle">{new Date(p.created_at).toLocaleDateString(intl())}</div>
                                                    </div>
                                                    {p.receipt_id ? (
                                                        <a
                                                            href={`/receipt/${p.receipt_id}`}
                                                            target="_blank"
                                                            className="px-2 py-1 text-xs bg-success-soft text-success border border-success/25 rounded-control hover:bg-success/15 font-semibold"
                                                        >
                                                            {tx("קבלה")}
                                                        </a>
                                                    ) : p.status === "paid" && p.type !== "refund" ? (
                                                        <button
                                                            type="button"
                                                            onClick={async () => {
                                                                setCreatingInvoiceFor(p.id);
                                                                try {
                                                                    const res = await apiFetch<{ invoice_id: string }>(`/api/invoices/from-payment/${p.id}`, { method: "POST" });
                                                                    toast.success(tx("קבלה נוצרה בהצלחה!"));
                                                                    loadData();
                                                                    loadInvoices();
                                                                    if (res.invoice_id) window.open(`/receipt/${res.invoice_id}`, "_blank");
                                                                } catch (e: any) {
                                                                    toast.error(e?.message || tx("שגיאה ביצירת קבלה"));
                                                                } finally {
                                                                    setCreatingInvoiceFor(null);
                                                                }
                                                            }}
                                                            disabled={creatingInvoiceFor === p.id}
                                                            className="px-2 py-1 text-xs bg-brand-soft text-brand-text border border-brand/25 rounded-control hover:bg-brand-soft-strong font-semibold disabled:opacity-50"
                                                        >
                                                            {creatingInvoiceFor === p.id ? "..." : tx("צור קבלה")}
                                                        </button>
                                                    ) : null}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Invoices / Documents */}
                            <div className="rounded-control border bg-white p-5 shadow-raised">
                                <div className="flex justify-between items-center mb-4 border-b pb-2">
                                    <h3 className="text-lg font-semibold">{tx("מסמכים")}</h3>
                                    <a href={`/invoices?client_id=${id}`}
                                        className="text-sm text-brand-text hover:text-brand-text font-bold bg-brand-soft px-3 py-1.5 rounded-control transition-colors">
                                        {tx("+ מסמך חדש")}
                                    </a>
                                </div>
                                {invoices.length === 0 ? (
                                    <div className="text-sm text-ink-muted">{tx("אין מסמכים עדיין.")}</div>
                                ) : (
                                    <div className="space-y-2">
                                        {invoices.map(inv => {
                                            const typeColors: Record<string, string> = {
                                                receipt: "bg-brand-soft text-brand-text border-brand/25",
                                                invoice_tax_receipt: "bg-success-soft text-success border-success/25",
                                                invoice_tax: "bg-brand-soft text-brand-text border-brand/25",
                                                credit: "bg-danger-soft text-danger border-danger/25",
                                                transaction: "bg-warning-soft text-warning border-warning/25",
                                            };
                                            const cls = typeColors[inv.doc_type] || "bg-surface-muted text-ink border-line";
                                            const isCredit = inv.doc_type === "credit";
                                            return (
                                                <div key={inv.id} className="flex items-center justify-between p-3 rounded-control border border-line bg-surface-muted text-sm">
                                                    <div>
                                                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${cls} ms-2`}>{tx(inv.doc_type_label)}</span>
                                                        <span className="font-bold">#{inv.doc_number}</span>
                                                        <div className="text-[10px] text-ink-subtle mt-0.5">{new Date(inv.issued_at).toLocaleDateString(intl())}</div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <span className={`font-bold ${isCredit ? "text-danger" : "text-success"}`}>
                                                            {isCredit ? "-" : ""}₪{Math.abs(inv.total_ils).toFixed(2)}
                                                        </span>
                                                        <button type="button"
                                                            onClick={() => window.open(`/receipt/${inv.id}`, "_blank")}
                                                            className="px-2 py-1 text-xs bg-brand-soft text-brand-text border border-brand/25 rounded-control hover:bg-brand-soft-strong">
                                                            PDF
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Treatment photos */}
                            <div className="rounded-control border bg-white p-5 shadow-raised">
                                <div className="flex items-center justify-between mb-4 border-b pb-2">
                                    <h3 className="text-lg font-semibold">{tx("תמונות טיפול")}</h3>
                                    <label className={`flex items-center gap-1.5 px-3 py-1.5 rounded-control text-sm font-bold cursor-pointer transition-colors ${uploadingPhoto ? "bg-surface-muted text-ink-subtle cursor-not-allowed" : "bg-brand-soft text-brand-text hover:bg-brand-soft-strong"}`}>
                                        {uploadingPhoto ? tx("מעלה...") : tx("+ הוסף תמונה")}
                                        <input type="file" accept="image/*" className="hidden" onChange={uploadPhoto} disabled={uploadingPhoto} />
                                    </label>
                                </div>
                                {photos.length === 0 ? (
                                    <div className="text-center py-8 border-2 border-dashed border-line rounded-control">
                                        <Camera className="mx-auto mb-2 h-8 w-8 text-ink-subtle" aria-hidden />
                                        <p className="text-sm text-ink-subtle">{tx("אין תמונות עדיין — העלה תמונה מהטיפול")}</p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                                        {photos.map(photo => (
                                            <div key={photo.id} className="relative group aspect-square rounded-control overflow-hidden bg-surface-muted">
                                                <img
                                                    src={photo.photo_url.startsWith("/") ? `${(process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "")}${photo.photo_url}` : photo.photo_url}
                                                    alt={photo.caption || ""}
                                                    className="w-full h-full object-cover"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => deletePhoto(photo.id)}
                                                    className="absolute top-1 start-1 w-6 h-6 bg-danger text-white rounded-full text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                                                >
                                                    ×
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* The single marketing switch — marketing only; service messages always go out */}
                            <div className="rounded-control border bg-white p-5 shadow-raised">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h3 className="text-base font-semibold text-ink">{tx("הודעות שיווקיות")}</h3>
                                        <p className={`text-xs mt-0.5 font-medium ${profile.client.receives_marketing ? "text-success" : "text-danger"}`}>
                                            {profile.client.receives_marketing ? tx("מקבל/ת הודעות שיווקיות") : tx("לא מקבל/ת הודעות שיווקיות")}
                                        </p>
                                        <p className="text-xs mt-0.5 text-ink-subtle">{tx("תזכורות, אישורי תור וקבלות נשלחים תמיד")}</p>
                                    </div>
                                    <Switch checked={!!profile.client.receives_marketing} onChange={handleToggleMarketing}
                                        title={profile.client.receives_marketing ? tx("לחץ להפסקת הודעות שיווקיות") : tx("לחץ לחידוש הודעות שיווקיות")} />
                                </div>
                            </div>

                            {/* Messages */}
                            <div className="rounded-control border bg-white p-5 shadow-raised">
                                <h3 className="text-lg font-semibold mb-4 border-b pb-2">{tx("לוג הודעות שנשלחו")}</h3>
                                <div className="space-y-2">
                                    {profile.messages.length === 0 ? (
                                        <div className="text-sm text-ink-muted">{tx("לא נשלחו הודעות.")}</div>
                                    ) : (
                                        profile.messages.map((m) => {
                                            const ChannelIcon = m.channel === 'whatsapp' ? MessageCircle : m.channel === 'sms' ? Smartphone : Mail;
                                            const channelName = m.channel === 'whatsapp' ? 'WhatsApp' : m.channel === 'sms' ? 'SMS' : 'Email';
                                            const statusBadge = () => {
                                                switch (m.status) {
                                                    case 'sent':    return { label: tx("✓ נשלח"), cls: 'bg-success-soft text-success' };
                                                    case 'pending': return { label: tx("ממתין..."), cls: 'bg-warning-soft text-warning' };
                                                    case 'failed':  return { label: tx("✗ נכשל"), cls: 'bg-danger-soft text-danger' };
                                                    case 'canceled': return { label: tx("בוטל"), cls: 'bg-surface-muted text-ink-muted' };
                                                    default:        return { label: m.status, cls: 'bg-surface-muted text-ink-muted' };
                                                }
                                            };
                                            const badge = statusBadge();
                                            return (
                                                <div key={m.id} className="p-3 rounded-control border border-line bg-surface-muted text-sm hover:border-line transition-colors">
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-3">
                                                            <ChannelIcon className="h-5 w-5 text-ink-subtle" aria-hidden />
                                                            <div>
                                                                <div className="font-bold text-ink">{channelName}</div>
                                                                <div className="text-[11px] text-ink-subtle">{new Date(m.created_at).toLocaleString(intl())}</div>
                                                            </div>
                                                        </div>
                                                        <div className={`text-xs font-medium px-2 py-1 rounded-md ${badge.cls}`}>
                                                            {badge.label}
                                                        </div>
                                                    </div>
                                                    {m.status === 'failed' && m.last_error && (
                                                        <div className="mt-1.5 text-[11px] text-danger bg-danger-soft rounded px-2 py-1 border border-danger/25 break-words">
                                                            {m.last_error}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>

                            {/* Ledger */}
                            <div className="rounded-control border bg-white p-5 shadow-raised">
                                <h3 className="text-lg font-semibold mb-4 border-b pb-2">{tx("תנועות ועו״ש מועדון")}</h3>
                                <div className="space-y-3">
                                    {profile.ledger.length === 0 ? (
                                        <div className="text-sm text-ink-muted">{tx("לא נמצאו תנועות מועדון.")}</div>
                                    ) : (
                                        profile.ledger.map((l) => (
                                            <div key={l.id} className="group flex items-center justify-between p-3 rounded-card bg-surface border border-line hover:shadow-md transition-all">
                                                <div className="flex items-center gap-3 w-[70%]">
                                                    <div className={`flex items-center justify-center w-10 h-10 rounded-full ${l.delta_points > 0 ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
                                                        {l.delta_points > 0 ? (
                                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
                                                        ) : (
                                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" /></svg>
                                                        )}
                                                    </div>
                                                    <div className="overflow-hidden">
                                                        <div className="font-bold text-ink text-sm truncate" title={l.reason || tx("פעולה כללית")}>{l.reason || tx("פעולה כללית")}</div>
                                                        <div className="text-xs text-ink-subtle font-medium">{new Date(l.created_at).toLocaleString(intl())}</div>
                                                    </div>
                                                </div>
                                                <div className="text-end w-[30%]">
                                                    <div className={`font-black text-lg ${l.delta_points > 0 ? 'text-success' : 'text-danger'}`} dir="ltr">
                                                        {l.delta_points > 0 ? '+' : ''}{l.delta_points}
                                                    </div>
                                                    <div className="text-[10px] text-ink-subtle font-bold uppercase">Points</div>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>

                        </div>
                    </div>
                )}

                {isPaymentModalOpen && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4">
                        <div className="bg-white rounded-dialog w-full max-w-md shadow-overlay overflow-hidden animate-in zoom-in-95 duration-200">
                            <div className="bg-success p-4 text-white">
                                <div className="flex justify-between items-center mb-1">
                                    <h3 className="text-lg font-bold">{tx("הקלטת תשלום / זיכוי")}</h3>
                                    <button onClick={() => { setIsPaymentModalOpen(false); setCouponCode(""); setCouponResult(null); }} className="text-white/80 hover:text-white text-xl">✕</button>
                                </div>
                            </div>

                            <div className="p-4 space-y-4">
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-ink-muted uppercase mb-2">{tx("סוג פעולה")}</label>
                                        <select
                                            value={paymentType}
                                            onChange={e => setPaymentType(e.target.value)}
                                            className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 text-sm font-bold text-ink focus:ring-2 focus:ring-success outline-none"
                                        >
                                            <option value="payment">{tx("תשלום רגיל")}</option>
                                            <option value="deposit">{tx("מקדמה")}</option>
                                            <option value="refund">{tx("זיכוי (החזר)")}</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-ink-muted uppercase mb-2">{tx("אמצעי תשלום")}</label>
                                        <select
                                            value={paymentMethod}
                                            onChange={e => setPaymentMethod(e.target.value)}
                                            className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 text-sm font-bold text-ink focus:ring-2 focus:ring-success outline-none"
                                        >
                                            <option value="cash">{tx("מזומן")}</option>
                                            <option value="credit_card">{tx("אשראי")}</option>
                                            <option value="bit">{tx("ביט (Bit)")}</option>
                                            <option value="paybox">{tx("פייבוקס (Paybox)")}</option>
                                            <option value="bank_transfer">{tx("העברה בנקאית")}</option>
                                        </select>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-ink-muted uppercase mb-2">{tx("שיוך לתור (עסקה)")}</label>
                                    <select
                                        value={selectedApptId}
                                        onChange={e => {
                                            const apptId = e.target.value;
                                            setSelectedApptId(apptId);
                                            // Auto-fill with remaining balance (total minus already paid)
                                            const appt = appointments.find(a => a.id === apptId);
                                            if (appt) {
                                                const paid = payments
                                                    .filter(p => p.appointment_id === apptId && p.status === "paid" && p.type !== "refund")
                                                    .reduce((s, p) => s + p.amount_cents, 0);
                                                const refunded = payments
                                                    .filter(p => p.appointment_id === apptId && p.status === "paid" && p.type === "refund")
                                                    .reduce((s, p) => s + p.amount_cents, 0);
                                                const remaining = Math.max(0, appt.total_price_cents - paid + refunded);
                                                setPaymentAmount(remaining > 0 ? (remaining / 100).toFixed(0) : "");
                                            }
                                        }}
                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 text-sm font-medium text-ink focus:ring-2 focus:ring-success outline-none"
                                    >
                                        {appointments.map(a => {
                                            const paid = payments.filter(p => p.appointment_id === a.id && p.status === "paid" && p.type !== "refund").reduce((s, p) => s + p.amount_cents, 0);
                                            const remaining = Math.max(0, a.total_price_cents - paid);
                                            return (
                                                <option key={a.id} value={a.id}>
                                                    {new Date(a.starts_at).toLocaleDateString(intl())} - {a.title}{tx(" · יתרה: ")}{(remaining / 100).toFixed(0)}₪ / {(a.total_price_cents / 100).toFixed(0)}₪
                                                </option>
                                            );
                                        })}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-ink-muted uppercase mb-2">{tx("מימוש נקודות (1 נקודה = 1 ₪)")}</label>
                                    {/* Points input — auto-calculates cash */}
                                    <div className="relative mb-3">
                                        <input
                                            type="number"
                                            min="0"
                                            max={Math.min(
                                                profile?.points_balance || 0,
                                                (() => { const a = appointments.find(a => a.id === selectedApptId); return a ? a.total_price_cents / 100 : 9999; })()
                                            )}
                                            value={pointsRedeemed}
                                            onChange={e => {
                                                const pts = parseInt(e.target.value || "0", 10);
                                                const maxPts = Math.min(profile?.points_balance || 0, (() => { const a = appointments.find(a => a.id === selectedApptId); return a ? a.total_price_cents / 100 : 9999; })());
                                                const clamped = Math.max(0, Math.min(pts, maxPts));
                                                setPointsRedeemed(String(clamped));
                                                // Auto-calc cash
                                                const appt = appointments.find(a => a.id === selectedApptId);
                                                if (appt) {
                                                    const cash = Math.max(0, appt.total_price_cents / 100 - clamped);
                                                    setPaymentAmount(cash === 0 ? "" : String(cash));
                                                }
                                            }}
                                            className="w-full bg-warning-soft border-2 border-warning/25 rounded-control px-4 py-3 text-2xl font-black text-warning focus:ring-4 focus:ring-warning/10 outline-none text-left appearance-none"
                                            dir="ltr"
                                        />
                                        <Star className="absolute start-4 top-1/2 -translate-y-1/2 h-5 w-5 text-warning" aria-hidden />
                                        <div className="text-[10px] text-ink-subtle mt-1">{tx("יתרת נקודות ללקוח: ")}{profile?.points_balance || 0}{tx(" נק׳")}</div>
                                    </div>

                                    {/* Summary bar */}
                                    {(() => {
                                        const appt = appointments.find(a => a.id === selectedApptId);
                                        const pts = parseInt(pointsRedeemed || "0", 10);
                                        if (!appt || pts === 0) return null;
                                        const cash = Math.max(0, appt.total_price_cents / 100 - pts);
                                        return (
                                            <div className="flex items-center justify-between bg-success-soft border border-success/25 rounded-control px-4 py-3 mb-3 text-sm">
                                                <div className="text-ink-muted">
                                                    <span className="font-bold text-ink">{(appt.total_price_cents / 100).toFixed(0)} ₪</span> {tx("מחיר תור")}
                                                    <span className="mx-2 text-ink-subtle">−</span>
                                                    <span className="font-bold text-warning">{pts}{tx(" נק׳")}</span>
                                                </div>
                                                <div className="font-black text-success text-base">
                                                    = {cash.toFixed(0)} {tx("₪ לתשלום")}
                                                </div>
                                            </div>
                                        );
                                    })()}

                                    {/* Cash amount — readonly when points are set */}
                                    <label className="block text-xs font-bold text-ink-muted uppercase mb-2">{tx("סכום לחיוב במזומן / אשראי")}</label>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            step="0.1"
                                            placeholder="0.00"
                                            value={paymentAmount}
                                            onChange={e => setPaymentAmount(e.target.value)}
                                            className="w-full bg-surface-muted border-none rounded-control px-4 py-3 text-xl font-black text-ink focus:ring-4 focus:ring-success/20 outline-none text-left appearance-none"
                                            dir="ltr"
                                        />
                                        <span className="absolute start-4 top-1/2 -translate-y-1/2 text-lg font-bold text-ink-subtle">₪</span>
                                    </div>
                                </div>

                                {/* Birthday Coupon */}
                                <div>
                                    <label className="block text-xs font-bold text-ink-muted uppercase mb-2">{tx("קוד קופון יום הולדת")}</label>
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            value={couponCode}
                                            onChange={e => { setCouponCode(e.target.value.toUpperCase()); setCouponResult(null); }}
                                            onKeyDown={e => { if (e.key === "Enter") handleValidateCoupon(); }}
                                            placeholder="BD202505-XXXXXX"
                                            className="flex-1 bg-brand-soft border border-brand/25 rounded-control px-4 py-3 text-sm font-mono font-bold text-brand-text outline-none focus:ring-2 focus:ring-brand-text uppercase placeholder:normal-case placeholder:font-normal placeholder:text-ink-subtle"
                                            dir="ltr"
                                        />
                                        <button
                                            type="button"
                                            onClick={handleValidateCoupon}
                                            disabled={!couponCode.trim() || isValidatingCoupon}
                                            className="px-4 py-2 bg-brand hover:bg-brand-hover text-on-brand text-sm font-bold rounded-control disabled:opacity-40 transition-colors"
                                        >
                                            {isValidatingCoupon ? tx("בודק...") : tx("אמת")}
                                        </button>
                                    </div>
                                    {couponResult && (
                                        <div className={`mt-2 px-4 py-2 rounded-control text-sm font-bold flex items-center gap-2 ${couponResult.valid ? "bg-brand-soft text-brand-text border border-brand/25" : "bg-danger-soft text-danger border border-danger/25"}`}>
                                            {couponResult.valid ? <CircleCheck className="h-4 w-4 shrink-0" aria-hidden /> : <CircleX className="h-4 w-4 shrink-0" aria-hidden />}
                                            <span>{couponResult.message}</span>
                                            {couponResult.valid && paymentAmount && (
                                                <span className="ms-auto text-xs font-black text-brand-text">
                                                    {tx("חסכון: ₪")}{(parseFloat(paymentAmount) * couponResult.discount_percent / 100).toFixed(2)}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-ink-muted uppercase mb-2">{tx("הערות לתיעוד")}</label>
                                    <textarea
                                        value={paymentNotes}
                                        onChange={e => setPaymentNotes(e.target.value)}
                                        rows={2}
                                        placeholder={tx("לדוגמה: שולם עבור חבילת 10 טיפולים...")}
                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-success resize-none"
                                    />
                                </div>
                            </div>

                            <div className="p-6 bg-surface-muted border-t border-line flex gap-3">
                                <button
                                    onClick={() => { setIsPaymentModalOpen(false); setCouponCode(""); setCouponResult(null); }}
                                    className="flex-1 py-2 text-sm font-bold text-ink-muted hover:bg-line rounded-control transition-colors"
                                >
                                    {tx("ביטול")}
                                </button>
                                <button
                                    onClick={handleSavePayment}
                                    disabled={isSavingPayment || (!paymentAmount && (!pointsRedeemed || pointsRedeemed === "0"))}
                                    className="flex-[2] py-2 bg-success hover:bg-success/90 text-white font-bold rounded-control shadow-raised transition-all disabled:opacity-50 disabled:shadow-none"
                                >
                                    {isSavingPayment ? tx("מעבד...") : tx("אישור ושמירת תשלום")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Appointment History Modal */}
                {isApptModalOpen && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4">
                        <div className="bg-white rounded-dialog w-full max-w-2xl shadow-overlay overflow-hidden flex flex-col max-h-[85dvh] animate-in zoom-in-95 duration-200">
                            <div className="bg-ink p-5 text-white flex justify-between items-center">
                                <h3 className="text-lg font-bold">{tx("היסטוריית תורים")}</h3>
                                <button onClick={() => setIsApptModalOpen(false)} className="text-white/80 hover:text-white text-xl">✕</button>
                            </div>
                            <div className="p-4 overflow-y-auto space-y-3 flex-1 bg-surface-muted">
                                {appointments.length === 0 ? (
                                    <div className="text-sm text-ink-muted text-center py-8">{tx("אין תורים מתועדים.")}</div>
                                ) : (
                                    appointments.map((a) => (
                                        <div key={a.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-control border border-line bg-white shadow-raised hover:shadow-md transition-shadow group relative ps-12">
                                            <button
                                                onClick={() => handleDeleteAppt(a.id)}
                                                className="absolute start-4 top-1/2 -translate-y-1/2 text-danger hover:text-danger hover:bg-danger-soft p-2 rounded-control transition-colors border border-transparent hover:border-danger/25"
                                                title={tx("מחק תור")}
                                            >
                                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                </svg>
                                            </button>
                                            <div>
                                                <div className="font-bold text-ink text-sm">{a.title} {a.artist_name ? `(${a.artist_name})` : ""}</div>
                                                <div className="text-xs text-ink-muted mt-1 font-medium">
                                                    {new Date(a.starts_at).toLocaleString(intl())}
                                                </div>
                                            </div>
                                            <div className="mt-3 sm:mt-0 flex flex-col items-end gap-1">
                                                <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${a.status === 'scheduled' ? 'bg-brand-soft-strong text-brand-text' :
                                                    a.status === 'completed' || a.status === 'done' ? 'bg-success-soft text-success' :
                                                        'bg-danger-soft text-danger'
                                                    }`}>
                                                    {a.status === 'scheduled' ? tx("מתוכנן") : a.status === 'completed' || a.status === 'done' ? tx("בוצע") : tx("בוטל")}
                                                </span>
                                                <span className="text-xs font-bold text-ink-subtle" dir="ltr">₪{(a.total_price_cents / 100).toFixed(0)}</span>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </AppShell>
        </RequireAuth>
    );
}
