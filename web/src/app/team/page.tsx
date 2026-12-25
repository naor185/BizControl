"use client";
import PickerBox from "@/components/ui/picker-box";
import { toast } from "@/lib/toast";
import { BarChart3, Briefcase, CalendarClock, CalendarRange, CircleHelp, ClipboardList, Crown, Inbox, Target, TriangleAlert, User, Users, Wallet } from "lucide-react";
import { useTerms } from "@/lib/useTerms";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import { apiFetch, getCurrentUserRole } from "@/lib/api";
import { isNativeApp } from "@/lib/platform";
import PasswordInput from "@/components/PasswordInput";
import StaffSessionsModal from "@/components/StaffSessionsModal";
import ManagerPermissions from "@/components/ManagerPermissions";
import WorkerPermissions from "@/components/WorkerPermissions";
import ClockCode from "@/components/team/ClockCode";
import TodayPanel from "@/components/team/TodayPanel";
import PayrollPanel from "@/components/team/PayrollPanel";
import SchedulePanel from "@/components/team/SchedulePanel";
import RequestsPanel from "@/components/team/RequestsPanel";
import ReportsPanel from "@/components/team/ReportsPanel";
import TasksPanel from "@/components/team/TasksPanel";
import GoalsPanel from "@/components/team/GoalsPanel";

import { tx } from "@/lib/i18n";
// The workers center (the owner, 2026-10-19: "one place for everything about the workers"): היום — who is on shift,
// who hasn't clocked in, who finished; צוות — the team, its roles and pay, the attendance clock's settings;
// סידור עבודה — the week's shifts and the workers' constraints (stage 2); שעות ושכר — the month's pay and the
// accountant (for who may see the money); בקשות — swaps and time off to approve (stage 3).
// דוחות — the schedule against the clock: lateness, absences, overtime (stage 4).
// ?tab=today|tasks|goals|schedule|requests|team|pay|reports
type Tab = "today" | "tasks" | "goals" | "schedule" | "requests" | "team" | "pay" | "reports";
const TABS: { id: Tab; label: string; icon: typeof Users }[] = [
    { id: "today", label: tx("היום"), icon: CalendarClock },
    // personal and shared tasks, and each worker's sales goal (the owner, 2026-10-27)
    { id: "tasks", label: tx("משימות"), icon: ClipboardList },
    { id: "goals", label: tx("יעדים"), icon: Target },
    { id: "schedule", label: tx("סידור"), icon: CalendarRange },
    { id: "requests", label: tx("בקשות"), icon: Inbox },
    { id: "team", label: tx("צוות"), icon: Users },
    { id: "pay", label: tx("שכר"), icon: Wallet },
    { id: "reports", label: tx("דוחות"), icon: BarChart3 },
];

type Artist = {
    id: string;
    email: string;
    display_name: string;
    role: string;
    is_active: boolean;
    calendar_color?: string | null;
    pay_type: "hourly" | "commission" | "none" | "global";
    hourly_rate: number;
    work_start?: string | null;
    portfolio_link?: string | null;
    commission_rate: number;
    global_salary: number;
} & ClassPay;

// Pay for teaching group classes — the owner's choice, on top of the regular pay (app/services/class_payroll.py)
type ClassPayMode = "none" | "per_class" | "per_participant" | "both" | "percent";
type ClassPay = {
    class_pay_mode: ClassPayMode;
    class_pay_per_class: number;
    class_pay_per_participant: number;
    class_pay_minimum: number;
    class_pay_percent: number;
    class_pay_counts: "attended" | "booked";
};
const NO_CLASS_PAY: ClassPay = {
    class_pay_mode: "none", class_pay_per_class: 0, class_pay_per_participant: 0, class_pay_minimum: 0,
    class_pay_percent: 0, class_pay_counts: "attended",
};
const CLASS_PAY_MODES: { value: ClassPayMode; label: string }[] = [
    { value: "none", label: tx("בלי") },
    { value: "per_class", label: tx("סכום לשיעור") },
    { value: "per_participant", label: tx("לכל משתתף") },
    { value: "both", label: tx("סכום + לכל משתתף") },
    { value: "percent", label: tx("אחוז מהכניסות הבודדות") },
];

function classPaySummary(a: ClassPay): string | null {
    switch (a.class_pay_mode) {
        case "per_class": return tx("שיעורים: ₪{0} לשיעור", { 0: a.class_pay_per_class });
        case "per_participant": return tx("שיעורים: ₪{0} למשתתף{1}", { 0: a.class_pay_per_participant, 1: Number(a.class_pay_minimum) ? tx(" (מינימום ₪{0})", { 0: a.class_pay_minimum }) : "" });
        case "both": return tx("שיעורים: ₪{0} + ₪{1} למשתתף", { 0: a.class_pay_per_class, 1: a.class_pay_per_participant });
        case "percent": return tx("שיעורים: {0}% מהכניסות הבודדות", { 0: a.class_pay_percent });
        default: return null;
    }
}

// Preset colors for artists
const COLOR_PRESETS = [
    "#3b82f6", // Blue
    "#10b981", // Emerald
    "#ef4444", // Red
    "#8b5cf6", // Violet
    "#f59e0b", // Amber
    "#ec4899", // Pink
    "#06b6d4", // Cyan
    "#14b8a6", // Teal
    "#f97316", // Orange
    "#6366f1", // Indigo
];

// the tab comes from the address (?tab=), so the hub's "שעות ושכר" and the old pay address open it
export default function TeamPage() {
    return <Suspense fallback={null}><TeamCenter /></Suspense>;
}

function TeamCenter() {
    const terms = useTerms();   // the service giver's title in this business's words, not "אמן"
    const [emailHelp, setEmailHelp] = useState(false);
    const [artists, setArtists] = useState<Artist[]>([]);
    const [loading, setLoading] = useState(true);
    const [err, setErr] = useState<string | null>(null);

    // Modal state
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingUserId, setEditingUserId] = useState<string | null>(null);

    // Form states
    const [displayName, setDisplayName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [role, setRole] = useState<"artist" | "admin" | "staff">("artist");
    const [editingOwner, setEditingOwner] = useState(false);     // the owner's own row — his role doesn't change here
    // what a worker may do (components/WorkerPermissions): the role saved — a saved worker's switches save at once —
    // and a new worker's (or one made a worker now) switches, saved with them (the owner, 2026-10-27)
    const [savedRole, setSavedRole] = useState<string | null>(null);
    const [pendingPerms, setPendingPerms] = useState<Record<string, boolean>>({});
    const [calendarColor, setCalendarColor] = useState(COLOR_PRESETS[0]);
    const [isActive, setIsActive] = useState(true);
    const [payType, setPayType] = useState<"hourly" | "commission" | "none" | "global">("none");
    const [hourlyRate, setHourlyRate] = useState<number | "">("");
    const [workStart, setWorkStart] = useState("");      // a fixed start hour — without a schedule, early counts from it
    const [portfolioLink, setPortfolioLink] = useState("");   // their own portfolio — in the messages about their appointments
    const [commissionRate, setCommissionRate] = useState<number | "">("");
    const [globalSalary, setGlobalSalary] = useState<number | "">("");
    const [classPay, setClassPay] = useState<ClassPay>(NO_CLASS_PAY);
    const [classesOn, setClassesOn] = useState(false);

    // Deletion state
    const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
    const [sessionsFor, setSessionsFor] = useState<{ id: string; name: string } | null>(null);

    // the plan's staff — the owner counted (app/services/plan_limits.py)
    const [seats, setSeats] = useState<{ used: number; limit: number | null; left: number | null } | null>(null);
    const router = useRouter();
    const asked = useSearchParams().get("tab");
    const tab: Tab = asked === "team" || asked === "pay" || asked === "schedule" || asked === "requests" || asked === "reports"
        || asked === "tasks" || asked === "goals" ? asked : "today";
    const setTab = (t: Tab) => router.replace(t === "today" ? "/team" : `/team?tab=${t}`, { scroll: false });
    // the money tab: the owner, or a manager allowed money
    const [seesPay, setSeesPay] = useState(() => getCurrentUserRole() === "owner");
    useEffect(() => {
        if (getCurrentUserRole() === "owner") return;
        apiFetch<{ permissions?: { money?: boolean } }>("/api/auth/me").then(m => setSeesPay(!!m.permissions?.money)).catch(() => {});
    }, []);

    const loadArtists = async () => {
        setLoading(true);
        setErr(null);
        apiFetch<{ used: number; limit: number | null; left: number | null }>("/api/users/artists/seats").then(setSeats).catch(() => setSeats(null));
        try {
            const data = await apiFetch<Artist[]>("/api/users/artists");
            setArtists(data);
        } catch (e: any) {
            setErr(e?.message || tx("שגיאה בטעינת הצוות"));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadArtists();
        apiFetch<Record<string, boolean>>("/api/modules/me").then(m => setClassesOn(!!m?.classes)).catch(() => setClassesOn(false));
    }, []);

    const openCreateModal = () => {
        setEditingUserId(null);
        setDisplayName("");
        setEmail("");
        setPassword("");
        setRole("artist");
        setEditingOwner(false);
        setSavedRole(null);
        setPendingPerms({});
        setCalendarColor(COLOR_PRESETS[0]);
        setIsActive(true);
        setPayType("hourly");
        setHourlyRate("");
        setWorkStart("");
        setPortfolioLink("");
        setCommissionRate("");
        setGlobalSalary("");
        setClassPay(NO_CLASS_PAY);
        setIsModalOpen(true);
    };

    const openEditModal = (artist: Artist) => {
        setEditingUserId(artist.id);
        setDisplayName(artist.display_name || "");
        setEmail(artist.email || "");
        setPassword("");
        setSavedRole(artist.role);
        setPendingPerms({});
        setRole((artist.role === "admin" ? "admin" : artist.role === "staff" ? "staff" : "artist") as "artist" | "admin" | "staff");
        setEditingOwner(artist.role === "owner");
        setCalendarColor(artist.calendar_color || COLOR_PRESETS[0]);
        setIsActive(artist.is_active);
        setPayType((artist.pay_type === "none" || !artist.pay_type) ? "hourly" : artist.pay_type);
        setHourlyRate(artist.hourly_rate || "");
        setWorkStart(artist.work_start || "");
        setPortfolioLink(artist.portfolio_link || "");
        setCommissionRate(artist.commission_rate || "");
        setGlobalSalary(artist.global_salary || "");
        setClassPay({
            class_pay_mode: artist.class_pay_mode || "none",
            class_pay_per_class: Number(artist.class_pay_per_class) || 0,
            class_pay_per_participant: Number(artist.class_pay_per_participant) || 0,
            class_pay_minimum: Number(artist.class_pay_minimum) || 0,
            class_pay_percent: Number(artist.class_pay_percent) || 0,
            class_pay_counts: artist.class_pay_counts || "attended",
        });
        setIsModalOpen(true);
    };

    const handleSave = async () => {
        if (!displayName.trim() || (!editingUserId && (!email.trim() || !password.trim()))) {
            toast.error(tx("נא למלא את כל שדות החובה"));
            return;
        }

        try {
            const payload: any = {
                display_name: displayName,
                role,
                calendar_color: calendarColor,
                is_active: isActive,
                pay_type: payType,
                hourly_rate: hourlyRate === "" ? 0 : hourlyRate,
                commission_rate: commissionRate === "" ? 0 : commissionRate,
                global_salary: globalSalary === "" ? 0 : globalSalary,
                work_start: workStart,
                portfolio_link: portfolioLink.trim(),
                ...(classesOn ? classPay : {}),
            };

            let savedId = editingUserId;
            if (editingUserId) {
                if (password.trim()) payload.password = password;
                await apiFetch(`/api/users/artists/${editingUserId}`, {
                    method: "PATCH",
                    body: JSON.stringify(payload)
                });
            } else {
                payload.email = email;
                payload.password = password;
                const created = await apiFetch<{ id: string }>("/api/users/artists", {
                    method: "POST",
                    body: JSON.stringify(payload)
                });
                savedId = created.id;
            }
            // a new worker's switches (or one made a worker now) — saved with them
            if (savedId && (role === "artist" || role === "staff") && Object.values(pendingPerms).some(Boolean)) {
                await apiFetch(`/api/users/artists/${savedId}/worker-permissions`, {
                    method: "PUT", body: JSON.stringify({ permissions: pendingPerms }),
                });
            }

            setIsModalOpen(false);
            loadArtists();
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה בשמירת חבר הצוות"));
        }
    };

    const handleDelete = async () => {
        if (!deletingUserId) return;
        try {
            await apiFetch(`/api/users/artists/${deletingUserId}`, { method: "DELETE" });
            setDeletingUserId(null);
            loadArtists();
        } catch (e: any) {
            toast.error(e?.message || tx("שגיאה במחיקת משתמש"));
        }
    };

    return (
        <RequireAuth>
            <AppShell title={tx("מרכז העובדים")}>
                <div className="p-4 md:p-8 max-w-[1200px] mx-auto space-y-8 animate-in fade-in duration-500">

                    {/* Header */}
                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                        <div>
                            <h1 className="text-3xl font-black text-ink tracking-tight">{tx("מרכז העובדים")}</h1>
                            <p className="mt-2 text-ink-muted max-w-xl leading-relaxed">
                                {tx("מי בעבודה היום, הצוות והרשאות, שעון הנוכחות, שעות ושכר.")}
                            </p>
                        </div>
                        {tab === "team" && <div className="flex flex-col items-stretch md:items-end gap-1.5 w-full md:w-auto">
                            <button
                                onClick={openCreateModal}
                                disabled={seats?.left === 0}
                                className="flex items-center justify-center gap-2 bg-brand text-on-brand px-5 py-2.5 rounded-control font-bold shadow-lg shadow-sky-600/20 hover:bg-brand-hover hover:-translate-y-0.5 transition-all w-full md:w-auto disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:bg-brand"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                                </svg>
                                {tx("הוסף איש צוות")}
                            </button>
                            {seats?.limit != null && (
                                <p className={`text-xs ${seats.left === 0 ? "text-warning font-semibold" : "text-ink-muted"}`}>
                                    {seats.used}{tx(" מתוך ")}{seats.limit} {tx("אנשי צוות במסלול (כולל בעל העסק)")}
                                    {seats.left === 0 && !isNativeApp() && <> · <a href="/billing" className="underline">{tx("שדרוג מסלול")}</a></>}
                                </p>
                            )}
                        </div>}
                    </div>

                    <div role="tablist" aria-label={tx("מרכז העובדים")} className="flex gap-1 rounded-card bg-white p-1 border border-line/70 shadow-raised w-full md:w-fit max-w-full overflow-x-auto">
                        {TABS.filter(t => t.id !== "pay" || seesPay).map(t => (
                            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                                className={`flex-1 md:flex-none shrink-0 inline-flex items-center justify-center gap-1.5 min-h-11 px-2.5 md:px-4 whitespace-nowrap rounded-control text-sm font-bold transition ${tab === t.id ? "bg-ink text-white" : "text-ink-muted hover:bg-surface-muted"}`}>
                                <t.icon className="w-4 h-4 hidden sm:block" aria-hidden /> {t.label}
                            </button>
                        ))}
                    </div>

                    {tab === "today" && <TodayPanel />}
                    {tab === "tasks" && <TasksPanel />}
                    {tab === "goals" && <GoalsPanel />}
                    {tab === "schedule" && <SchedulePanel />}
                    {tab === "requests" && <RequestsPanel />}
                    {tab === "reports" && <ReportsPanel />}
                    {tab === "pay" && seesPay && <PayrollPanel />}

                    {tab === "team" && <>
                    <ClockCode />

                    {err && (
                        <div className="bg-danger-soft text-danger p-4 rounded-card border border-danger/25 flex items-center gap-3">
                            <TriangleAlert className="shrink-0 h-5 w-5" aria-hidden />
                            <p className="font-medium text-sm">{err}</p>
                        </div>
                    )}

                    {/* Artists List */}
                    <div className="bg-white rounded-dialog shadow-overlay shadow-slate-200/40 border border-line overflow-hidden">
                        {loading ? (
                            <div className="p-12 flex flex-col justify-center items-center">
                                <div className="animate-spin w-10 h-10 border-4 border-ink-subtle border-t-transparent rounded-full mb-4"></div>
                                <p className="text-ink-muted font-medium">{tx("טוען נתוני צוות...")}</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-start border-collapse">
                                    <thead>
                                        <tr className="bg-surface-muted/80 border-b border-line text-ink-muted text-sm">
                                            <th className="p-4 font-semibold w-16 text-center">{tx("צבע ביומן")}</th>
                                            <th className="p-4 font-semibold">{tx("שם תצוגה")}</th>
                                            <th className="p-4 font-semibold">{tx("אימייל (כניסה)")}</th>
                                            <th className="p-4 font-semibold">{tx("תפקיד")}</th>
                                            <th className="p-4 font-semibold">{tx("הגדרות שכר")}</th>
                                            <th className="p-4 font-semibold text-center">{tx("פעיל")}</th>
                                            <th className="p-4 font-semibold text-center">{tx("פעולות")}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-line">
                                        {artists.map(artist => (
                                            <tr key={artist.id} className="hover:bg-surface-muted/50 transition-colors group">
                                                <td className="p-4">
                                                    <div className="flex justify-center">
                                                        <div
                                                            className="w-8 h-8 rounded-full shadow-raised ring-1 ring-ink/5"
                                                            style={{ backgroundColor: artist.calendar_color || "#3b82f6" }}
                                                        ></div>
                                                    </div>
                                                </td>
                                                <td className="p-4 font-medium text-ink">{artist.display_name}</td>
                                                <td className="p-4 text-ink-muted" dir="ltr">{artist.email || "—"}</td>
                                                <td className="p-4">
                                                    <span className={`px-2.5 py-1 text-xs font-bold rounded-full ${
                                                        artist.role === "owner"  ? "bg-brand-soft-strong text-brand-text" :
                                                        artist.role === "admin"  ? "bg-brand-soft-strong text-brand-text" :
                                                        artist.role === "staff"  ? "bg-warning-soft text-warning" :
                                                                                   "bg-success-soft text-success"
                                                    }`}>
                                                        {artist.role === "owner"  ? tx("בעלים") :
                                                         artist.role === "admin"  ? tx("סגן מנהל") :
                                                         artist.role === "staff"  ? tx("עובד/ת") :
                                                                                    terms.staff}
                                                    </span>
                                                </td>
                                                <td className="p-4">
                                                    <div className="text-xs font-medium text-ink-muted">
                                                        {artist.pay_type === "hourly" ? tx("שעתי: ₪{0}/ש", { 0: artist.hourly_rate }) :
                                                         artist.pay_type === "commission" ? tx("עמלה: {0}%", { 0: artist.commission_rate }) :
                                                         artist.pay_type === "global" ? tx("גלובלי: ₪{0}/חודש", { 0: artist.global_salary }) :
                                                         tx("ללא שכר")}
                                                    </div>
                                                    {classesOn && classPaySummary(artist) && (
                                                        <div className="text-[11px] text-ink-muted mt-0.5">{classPaySummary(artist)}</div>
                                                    )}
                                                </td>
                                                <td className="p-4 text-center">
                                                    {artist.is_active ?
                                                        <span className="text-success w-full flex justify-center"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg></span> :
                                                        <span className="text-ink-subtle w-full flex justify-center"><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></span>
                                                    }
                                                </td>
                                                <td className="p-4">
                                                    <div className="flex items-center justify-center gap-2">
                                                        <button
                                                            onClick={() => openEditModal(artist)}
                                                            className="p-2 text-ink-subtle hover:text-brand-text hover:bg-brand-soft rounded-control transition-colors"
                                                            title={tx("ערוך")}
                                                        >
                                                            <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                                <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                                            </svg>
                                                        </button>
                                                        {artist.role !== 'owner' && (
                                                            <button
                                                                onClick={() => setSessionsFor({ id: artist.id, name: artist.display_name })}
                                                                className="p-2 text-ink-subtle hover:text-brand-text hover:bg-brand-soft rounded-control transition-colors"
                                                                title={tx("מכשירים מחוברים")}
                                                            >
                                                                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                                    <rect x="7" y="2" width="10" height="20" rx="2" />
                                                                    <path strokeLinecap="round" d="M11 18h2" />
                                                                </svg>
                                                            </button>
                                                        )}
                                                        {artist.role !== 'owner' && (
                                                            <button
                                                                onClick={() => setDeletingUserId(artist.id)}
                                                                className="p-2 text-ink-subtle hover:text-danger hover:bg-danger-soft rounded-control transition-colors"
                                                                title={tx("מחק")}
                                                            >
                                                                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                                </svg>
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                        {artists.length === 0 && !loading && (
                                            <tr>
                                                <td colSpan={6} className="p-8 text-center text-ink-muted">
                                                    {tx("לא נמצאו חברי צוות במערכת.")}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    <ManagerPermissions />
                    </>}
                </div>

                {/* Create/Edit Modal */}
                {isModalOpen && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
                        <div className="bg-white rounded-dialog w-full max-w-md shadow-overlay overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[90dvh]">
                            <div className="bg-surface-muted border-b border-line p-5 flex items-center justify-between shrink-0">
                                <h3 className="text-xl font-bold text-ink">{editingUserId ? tx("עריכת איש צוות") : tx("הוספת איש צוות")}</h3>
                                <button onClick={() => setIsModalOpen(false)} className="text-ink-subtle hover:text-ink-muted p-2 hover:bg-white rounded-full transition-colors">✕</button>
                            </div>

                            <div className="p-6 space-y-4 overflow-y-auto">
                                <div>
                                    <label className="block text-sm font-semibold text-ink mb-1">{tx("שם תצוגה (מופיע ללקוחות)")}</label>
                                    <input
                                        type="text"
                                        value={displayName}
                                        onChange={e => setDisplayName(e.target.value)}
                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-2 outline-none focus:ring-2 focus:ring-brand-text"
                                        placeholder={tx("שם תצוגה")}
                                    />
                                </div>

                                {/* their own portfolio — sent in the messages about their appointments (crud/automation._portfolio) */}
                                <div>
                                    <label htmlFor="portfolio_link" className="block text-sm font-semibold text-ink mb-1">{tx("קישור לתיק עבודות (לא חובה)")}</label>
                                    <input
                                        id="portfolio_link"
                                        type="url"
                                        inputMode="url"
                                        dir="ltr"
                                        value={portfolioLink}
                                        onChange={e => setPortfolioLink(e.target.value)}
                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-2 outline-none focus:ring-2 focus:ring-brand-text"
                                        placeholder="https://instagram.com/..."
                                    />
                                    <p className="text-xs text-ink-muted mt-1">
                                        {editingOwner
                                            ? tx("נשלח ללקוחות בהודעות על התורים שלך. ריק — יישלח הקישור של העסק מההגדרות.")
                                            : tx("נשלח ללקוחות בהודעות על התורים של העובד. ריק — לא יישלח תיק עבודות.")}
                                    </p>
                                </div>

                                {/* Role selector — not on the owner's own row; only the owner makes someone a manager */}
                                {!editingOwner && <div>
                                    <label className="block text-sm font-semibold text-ink mb-2">{tx("תפקיד")}</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {([
                                            { value: "artist", icon: Briefcase, label: terms.staff, desc: tx("גישה ליומן שלהם בלבד") },
                                            { value: "staff",  icon: User,    label: tx("איש/אשת צוות"), desc: tx("עובד/ת ללא ניהול") },
                                            { value: "admin",  icon: Crown,   label: tx("סגן מנהל"), desc: tx("ניהול — במה שבעל העסק מאפשר") },
                                        ] as const).filter(opt => opt.value !== "admin" || getCurrentUserRole() === "owner").map(opt => (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => setRole(opt.value)}
                                                className={[
                                                    "flex flex-col items-start gap-0.5 p-3 rounded-control border-2 text-start transition-all",
                                                    role === opt.value
                                                        ? "border-ink-subtle bg-ink text-white"
                                                        : "border-line bg-white text-ink hover:border-line-strong",
                                                ].join(" ")}
                                            >
                                                <opt.icon className="w-4 h-4 mb-0.5" />
                                                <span className="text-sm font-bold">{opt.label}</span>
                                                <span className={`text-[11px] ${role === opt.value ? "text-ink-subtle" : "text-ink-subtle"}`}>{opt.desc}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>}

                                {/* what this worker may do beyond their own calendar — the owner's (core/permissions) */}
                                {getCurrentUserRole() === "owner" && !editingOwner && (role === "artist" || role === "staff") && (
                                    <WorkerPermissions
                                        key={editingUserId || "new"}
                                        userId={editingUserId && (savedRole === "artist" || savedRole === "staff") ? editingUserId : null}
                                        name={displayName.trim()}
                                        pending={pendingPerms}
                                        onPending={setPendingPerms}
                                    />
                                )}

                                <div>
                                    <label className="block text-sm font-semibold text-ink mb-1">{tx("צבע ביומן")}</label>
                                    <p className="text-xs text-ink-muted mb-2">{tx("בחר צבע שבו יופיעו התורים של איש צוות זה ביומן.")}</p>
                                    <div className="flex flex-wrap gap-3">
                                        {COLOR_PRESETS.map(color => (
                                            <button
                                                key={color}
                                                type="button"
                                                onClick={() => setCalendarColor(color)}
                                                className={`w-10 h-10 rounded-full shadow-raised ring-2 ring-offset-2 transition-all ${calendarColor === color ? 'ring-ink-subtle scale-110' : 'ring-transparent hover:scale-105'}`}
                                                style={{ backgroundColor: color }}
                                            />
                                        ))}
                                    </div>
                                </div>

                                <div className="pt-4 border-t border-line">
                                    <label className="block text-sm font-semibold text-ink mb-1">{tx("הגדרות שכר (Payroll)")}</label>
                                    <div className="flex gap-2 mb-3">
                                        {([
                                            { value: "hourly",     label: tx("שעתי") },
                                            { value: "commission", label: tx("עמלה") },
                                            { value: "global",     label: tx("גלובלי") },
                                        ] as const).map((t) => (
                                            <button
                                                key={t.value}
                                                type="button"
                                                onClick={() => setPayType(t.value)}
                                                className={`flex-1 py-2 text-xs font-bold rounded-control border transition-all ${
                                                    payType === t.value
                                                    ? 'bg-brand text-on-brand border-brand-text shadow-md'
                                                    : 'bg-white text-ink-muted border-line hover:border-line-strong'
                                                }`}
                                            >
                                                {t.label}
                                            </button>
                                        ))}
                                    </div>

                                    {payType === "hourly" && (
                                        <div className="animate-in slide-in-from-top-2 duration-200">
                                            <label className="block text-xs font-bold text-ink-muted mb-1">{tx("תעריף שעה (₪)")}</label>
                                            <input
                                                type="number"
                                                value={hourlyRate}
                                                onChange={e => setHourlyRate(e.target.value === "" ? "" : Number(e.target.value))}
                                                className="w-full bg-surface-muted border border-line rounded-control px-4 py-2 outline-none focus:ring-2 focus:ring-brand-text"
                                                placeholder={tx("₪ לשעה")}
                                            />
                                            <label htmlFor="work_start" className="block text-xs font-bold text-ink-muted mt-3 mb-1">{tx("שעת התחלה קבועה (לא חובה)")}</label>
                                            <div className="flex items-center gap-2">
                                                <PickerBox type="time" label={tx("שעת התחלה קבועה (לא חובה)")} value={workStart} onChange={v => setWorkStart(v)} className="w-32 bg-surface-muted border border-line rounded-control px-3 py-2 outline-none focus:ring-2 focus:ring-brand-text" />
                                                {workStart && <button type="button" onClick={() => setWorkStart("")} className="text-xs font-semibold text-ink-muted underline">{tx("בלי")}</button>}
                                            </div>
                                            <p className="text-xs text-ink-muted mt-1">{tx("בימים בלי משמרת בסידור: כניסה לפני השעה הזו נספרת מהשעה הזו.")}</p>
                                        </div>
                                    )}

                                    {payType === "commission" && (
                                        <div className="animate-in slide-in-from-top-2 duration-200">
                                            <label className="block text-xs font-bold text-ink-muted mb-1">{tx("אחוז עמלה מהכנסות (%)")}</label>
                                            <input
                                                type="number"
                                                value={commissionRate}
                                                onChange={e => setCommissionRate(e.target.value === "" ? "" : Number(e.target.value))}
                                                className="w-full bg-surface-muted border border-line rounded-control px-4 py-2 outline-none focus:ring-2 focus:ring-brand-text"
                                                placeholder={tx("% עמלה")}
                                            />
                                        </div>
                                    )}

                                    {payType === "global" && (
                                        <div className="animate-in slide-in-from-top-2 duration-200">
                                            <label className="block text-xs font-bold text-ink-muted mb-1">{tx("שכר חודשי קבוע (₪)")}</label>
                                            <p className="text-[11px] text-ink-subtle mb-1.5">{tx("שכר גלובלי — סכום קבוע לחודש ללא קשר לשעות. נדרשת נוכחות לצורך מעקב.")}</p>
                                            <input
                                                type="number"
                                                value={globalSalary}
                                                onChange={e => setGlobalSalary(e.target.value === "" ? "" : Number(e.target.value))}
                                                className="w-full bg-surface-muted border border-line rounded-control px-4 py-2 outline-none focus:ring-2 focus:ring-brand-text"
                                                placeholder={tx("₪ לחודש")}
                                            />
                                        </div>
                                    )}
                                </div>

                                {classesOn && <ClassPaySection value={classPay} onChange={setClassPay} />}

                                <div className="pt-4 border-t border-line">
                                    {/* What this e-mail is — whose, who signs in with it, what they see (the owner, 2026-10-12): a tap
                                        on the "?" opens it (a phone has no hover), a pointer over it too */}
                                    <div className="flex items-center gap-1.5 mb-1">
                                        <label htmlFor="staff-email" className="text-sm font-semibold text-ink">{tx("אימייל (לכניסה למערכת)")}</label>
                                        <button type="button" aria-label={tx("מה זה המייל הזה?")} aria-expanded={emailHelp} aria-controls="staff-email-help"
                                            onClick={() => setEmailHelp(v => !v)}
                                            onMouseEnter={() => { if (window.matchMedia("(hover: hover)").matches) setEmailHelp(true); }}
                                            onMouseLeave={() => { if (window.matchMedia("(hover: hover)").matches) setEmailHelp(false); }}
                                            className="w-7 h-7 -my-1 flex items-center justify-center rounded-full text-ink-subtle hover:text-brand-text hover:bg-brand-soft">
                                            <CircleHelp className="w-4 h-4" aria-hidden />
                                        </button>
                                    </div>
                                    {emailHelp && (
                                        <div id="staff-email-help" role="note" className="mb-2 rounded-control border border-brand/25 bg-brand-soft p-3 text-xs leading-relaxed text-ink space-y-1.5">
                                            <p>{tx("זה המייל ")}<b>{tx("של העובד/ת")}</b>{tx(" — איתו הוא/היא נכנס/ת ל-BizControl, באפליקציה או באתר, עם הסיסמה שבוחרים כאן. לכל עובד מייל משלו, לא המייל של העסק.")}</p>
                                            <p className="font-semibold">{tx("מה רואים ביומן:")}</p>
                                            <ul className="space-y-1">
                                                {([
                                                    ["artist", terms.staff, tx("רק את התורים שלו/ה — לא את של האחרים, ובלי ניהול העסק.")],
                                                    ["staff", tx("איש/אשת צוות"), tx("רק את התורים שלו/ה — לא את של האחרים, ובלי ניהול העסק.")],
                                                    ["admin", tx("סגן מנהל"), tx("את כל היומן — התורים של כולם — ואת כל הניהול.")],
                                                ] as const).map(([r, name, what]) => (
                                                    <li key={r} className={role === r ? "font-bold text-ink" : ""}>
                                                        {role === r ? "◂ " : "• "}<b>{name}</b>: {what}
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}
                                    <input
                                        id="staff-email"
                                        type="email"
                                        value={email}
                                        onChange={e => setEmail(e.target.value)}
                                        disabled={!!editingUserId}
                                        dir="ltr"
                                        autoComplete="off"
                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-2 outline-none focus:ring-2 focus:ring-brand-text disabled:opacity-50"
                                        placeholder="user@example.com"
                                    />
                                    {editingUserId && <p className="text-xs text-ink-muted mt-1">{tx("לא ניתן לשנות אימייל למשתמש קיים.")}</p>}
                                </div>

                                {editingOwner ? (
                                    <p className="text-sm text-ink-muted bg-surface-muted border border-line rounded-control px-4 py-3">
                                        {tx("את הסיסמה שלך משנים ב")}<a href="/automation?tab=account" className="font-semibold text-brand-text underline">{tx("הגדרות ← החשבון שלי")}</a>{tx(", עם הסיסמה הנוכחית — כך אף אחד לא משנה אותה ממסך פתוח.")}
                                    </p>
                                ) : <div>
                                    <label className="block text-sm font-semibold text-ink mb-1">{tx("סיסמה ")}{editingUserId ? tx("(השאר ריק כדי לא לשנות)") : ''}</label>
                                    <PasswordInput
                                        value={password}
                                        onChange={e => setPassword(e.target.value)}
                                        dir="ltr"
                                        autoComplete="new-password"
                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-2 outline-none focus:ring-2 focus:ring-brand-text"
                                        placeholder="••••••••"
                                    />
                                </div>}

                                {editingUserId && (
                                    <label className="flex items-center gap-3 pt-4 border-t border-line cursor-pointer group">
                                        <div className="relative flex items-center">
                                            <input
                                                type="checkbox"
                                                checked={isActive}
                                                onChange={e => setIsActive(e.target.checked)}
                                                className="sr-only"
                                            />
                                            <div className={`w-11 h-6 rounded-full transition-colors ${isActive ? 'bg-success' : 'bg-line-strong'}`}></div>
                                            <div className={`absolute top-1 bg-white w-4 h-4 rounded-full transition-all shadow-raised ${isActive ? 'end-1' : 'end-6'}`}></div>
                                        </div>
                                        <div className="text-sm font-semibold text-ink group-hover:text-ink transition-colors">
                                            {tx("משתמש פעיל (מורשה להתחבר)")}
                                        </div>
                                    </label>
                                )}
                            </div>

                            <div className="bg-surface-muted p-5 flex justify-end gap-3 shrink-0 rounded-b-dialog">
                                <button onClick={() => setIsModalOpen(false)} className="px-5 py-2.5 text-sm font-bold text-ink-muted hover:bg-line rounded-control transition-colors">{tx("ביטול")}</button>
                                <button onClick={handleSave} className="px-6 py-2.5 text-sm font-bold text-on-brand bg-brand shadow-lg shadow-sky-600/20 hover:bg-brand-hover rounded-control transition-all">
                                    {tx("שמור שינויים")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Delete Modal */}
                {deletingUserId && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
                        <div className="bg-white rounded-dialog w-full max-w-sm shadow-overlay p-6 text-center animate-in zoom-in-95 duration-200">
                            <div className="w-16 h-16 bg-danger-soft text-danger rounded-full flex items-center justify-center mx-auto mb-4">
                                <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                            </div>
                            <h3 className="text-xl font-bold text-ink mb-2">{tx("הסרת איש צוות")}</h3>
                            <p className="text-sm text-ink-muted mb-6">{tx("האם אתה בטוח שברצונך להסיר איש צוות זה מהמערכת? פעולה זו תמנע ממנו להתחבר.")}</p>
                            <div className="flex justify-center gap-3">
                                <button onClick={() => setDeletingUserId(null)} className="px-5 py-2.5 text-sm font-bold text-ink-muted bg-surface-muted hover:bg-line rounded-control transition-colors">
                                    {tx("ביטול")}
                                </button>
                                <button onClick={handleDelete} className="px-5 py-2.5 text-sm font-bold text-white bg-danger hover:bg-danger/90 shadow-lg ring-1 ring-danger rounded-control transition-colors">
                                    {tx("כן, הסר")}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {sessionsFor && (
                    <StaffSessionsModal
                        userId={sessionsFor.id}
                        userName={sessionsFor.name}
                        onClose={() => setSessionsFor(null)}
                    />
                )}
            </AppShell>
        </RequireAuth>
    );
}


function ClassPaySection({ value: v, onChange }: { value: ClassPay; onChange: (v: ClassPay) => void }) {
    const set = (patch: Partial<ClassPay>) => onChange({ ...v, ...patch });
    const money = (label: string, key: "class_pay_per_class" | "class_pay_per_participant" | "class_pay_minimum", hint?: string) => (
        <div>
            <label htmlFor={key} className="block text-xs font-bold text-ink-muted mb-1">{label}</label>
            {hint && <p className="text-[11px] text-ink-subtle mb-1">{hint}</p>}
            <input id={key} type="number" min={0} inputMode="decimal" dir="ltr" value={v[key] || ""}
                onChange={e => set({ [key]: e.target.value === "" ? 0 : Math.max(0, Number(e.target.value)) })}
                className="w-full bg-surface-muted border border-line rounded-control px-4 py-2 outline-none focus:ring-2 focus:ring-brand-text" placeholder="₪" />
        </div>
    );
    const byParticipant = v.class_pay_mode === "per_participant" || v.class_pay_mode === "both";
    return (
        <div className="pt-4 border-t border-line">
            <p className="block text-sm font-semibold text-ink mb-1" id="class-pay-label">{tx("תשלום על שיעורים קבוצתיים")}</p>
            <p className="text-[11px] text-ink-subtle mb-2">{tx("בנוסף לשכר הרגיל. נספרים שיעורים שכבר התקיימו ושהוא/היא העביר/ה — גם כמחליף/ה.")}</p>
            <div role="radiogroup" aria-labelledby="class-pay-label" className="flex flex-wrap gap-2 mb-3">
                {CLASS_PAY_MODES.map(m => (
                    <button key={m.value} type="button" role="radio" aria-checked={v.class_pay_mode === m.value}
                        onClick={() => set({ class_pay_mode: m.value })}
                        className={`min-h-9 px-3 text-xs font-bold rounded-control border transition-all ${v.class_pay_mode === m.value
                            ? "bg-brand text-on-brand border-brand-text shadow-md" : "bg-white text-ink-muted border-line hover:border-line-strong"}`}>
                        {m.label}
                    </button>
                ))}
            </div>
            {v.class_pay_mode !== "none" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(v.class_pay_mode === "per_class" || v.class_pay_mode === "both") && money(tx("סכום לכל שיעור (₪)"), "class_pay_per_class")}
                    {byParticipant && money(tx("סכום לכל משתתף (₪)"), "class_pay_per_participant")}
                    {v.class_pay_mode === "per_participant" && money(tx("מינימום לשיעור (₪)"), "class_pay_minimum", tx("לא חובה — כשהגיעו מעט משתתפים"))}
                    {v.class_pay_mode === "percent" && (
                        <div className="sm:col-span-2">
                            <label htmlFor="class_pay_percent" className="block text-xs font-bold text-ink-muted mb-1">{tx("אחוז מהתשלומים על כניסות בודדות לשיעור (%)")}</label>
                            <p className="text-[11px] text-ink-subtle mb-1">{tx("תשלום על מנוי לא שייך לשיעור אחד, ולכן לא נספר. גם חיוב על ביטול מאוחר לא.")}</p>
                            <input id="class_pay_percent" type="number" min={0} max={100} inputMode="decimal" dir="ltr" value={v.class_pay_percent || ""}
                                onChange={e => set({ class_pay_percent: e.target.value === "" ? 0 : Math.min(100, Math.max(0, Number(e.target.value))) })}
                                className="w-full bg-surface-muted border border-line rounded-control px-4 py-2 outline-none focus:ring-2 focus:ring-brand-text" placeholder="%" />
                        </div>
                    )}
                    {byParticipant && (
                        <div className="sm:col-span-2">
                            <p className="block text-xs font-bold text-ink-muted mb-1" id="class-pay-counts">{tx("איך סופרים משתתפים")}</p>
                            <div role="radiogroup" aria-labelledby="class-pay-counts" className="flex flex-wrap gap-2">
                                {([["attended", tx("מי שסומן/ה שהגיע/ה")], ["booked", tx("כל מי שנרשם/ה (גם בלי סימון)")]] as const).map(([val, label]) => (
                                    <button key={val} type="button" role="radio" aria-checked={v.class_pay_counts === val}
                                        onClick={() => set({ class_pay_counts: val })}
                                        className={`min-h-9 px-3 text-xs font-semibold rounded-control border ${v.class_pay_counts === val
                                            ? "border-brand-text bg-brand-soft text-brand-text" : "border-line text-ink-muted"}`}>
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
