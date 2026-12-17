"use client";

// לוח בקרה — the one home screen (the owner, 2026-10-15: "דשבורד" and לוח בקרה became one). The look since 2026-12-18 —
// the owner's mockup: the greeting, four figures (the month's money, the calendar's fill, today's appointments, new
// leads), then ויקי's compact card, the money of the last 30 days and today's appointments; then the latest leads, what
// waits for the owner and BizFind's exposure. Under them, parts that open and close keep everything the screen always
// had: what waits (deposits, payment reports, payment links, gift cards — every action), the daily collection report,
// the calendar's fill (today, week, month), ויקי's full analysis and the leads. The setup checklist until it's done;
// the free trial's bar under it all (AppShell). Links into it: #leads, #viki, #payment-requests (lib/sectionLinks).
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
    BellRing, CalendarClock, CalendarDays, ChartPie, Coins, Gift, House, Link2, Receipt, Sparkles, Target, TriangleAlert,
    UsersRound, Wallet,
} from "lucide-react";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import { toast } from "@/lib/toast";
import { apiFetch } from "@/lib/api";
import PaymentModal from "@/components/PaymentModal";
import DepositConfirmModal, { type DepositToConfirm } from "@/components/DepositConfirmModal";
import PaymentRequestsCard from "@/components/PaymentRequestsCard";
import SetupChecklist from "@/components/SetupChecklist";
import LeadsContent from "@/components/LeadsContent";
import BizFindExposureCard from "@/components/BizFindExposureCard";
import VikiCard, { VikiInsights, useViki } from "@/components/viki/VikiCard";
import { useNewLeadsCount } from "@/lib/useNewLeadsCount";
import { SECTION_EVENT } from "@/lib/sectionLinks";
import { ICON_STROKE } from "@/lib/design";
import { Change, DashSection, KpiCard, Skeleton, Widget, ils } from "@/components/dashboard/ui";
import { RecentLeads, RevenueChart, TodayAppointments, type RecentLead, type TodayAppt } from "@/components/dashboard/Widgets";
import {
    DepositsList, GiftCardsList, PaymentReportsList, PendingActionRows,
    type ActionRow, type PendingDeposit, type PendingGiftCard, type PendingPayment,
} from "@/components/dashboard/ActionLists";
import { DailyReport, OccupancyDetails, Welcome, type DailyPayment, type OccupancyData, type TodayRevenue } from "@/components/dashboard/Reports";
import { intl, tx } from "@/lib/i18n";

type Overview = {
    first_name: string;
    cover_url: string | null;
    revenue: { month_cents: number; month_change_pct: number | null; month_days: { date: string; cents: number }[];
               days: { date: string; cents: number }[]; last_30_cents: number; last_30_change_pct: number | null };
    appointments: { today: TodayAppt[]; today_count: number; today_change_pct: number | null };
    leads: { last_7: number; last_7_change_pct: number | null; recent: RecentLead[] };
};

// the parts that open and close — the viewer's own choice, kept on the device
const LEADS_OPEN_KEY = "bizcontrol_overview_leads_open";       // the leads' — as before the new look
const DAILY_OPEN_KEY = "bizcontrol_dash_daily_open";
const remembered = (key: string) => { try { return localStorage.getItem(key) === "1"; } catch { return false; } };
const remember = (key: string, open: boolean) => { try { localStorage.setItem(key, open ? "1" : "0"); } catch { /* per-viewer convenience only */ } };

// the lists of what waits — a link to one of them opens "פעולות שדורשות טיפול"
const ACTION_TARGETS = ["actions", "pending-deposits", "payment-reports", "payment-requests", "pending-gift-cards"];

export default function Page() {
    const router = useRouter();
    const [leadsOpen, setLeadsOpen] = useState(() => remembered(LEADS_OPEN_KEY));
    const [dailyOpen, setDailyOpen] = useState(() => remembered(DAILY_OPEN_KEY));
    const [actionsOpen, setActionsOpen] = useState(false);
    const [occupancyOpen, setOccupancyOpen] = useState(false);
    const [vikiOpen, setVikiOpen] = useState(false);
    const newLeads = useNewLeadsCount();
    const viki = useViki();
    const [overview, setOverview] = useState<Overview | null>(null);
    const [dailyPayments, setDailyPayments] = useState<DailyPayment[]>([]);
    const [pendingPayments, setPendingPayments] = useState<PendingPayment[]>([]);
    const [pendingGiftCards, setPendingGiftCards] = useState<PendingGiftCard[]>([]);
    const [payLinks, setPayLinks] = useState({ open: 0, reported: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
    const [selectedAppt, setSelectedAppt] = useState<DailyPayment | null>(null);
    const [pendingDeposits, setPendingDeposits] = useState<PendingDeposit[]>([]);
    const [waivingDeposit, setWaivingDeposit] = useState<string | null>(null);
    // approving a deposit — the same window as the calendar's (components/DepositConfirmModal)
    const [depositCashier, setDepositCashier] = useState<DepositToConfirm | null>(null);
    const [occupancy, setOccupancy] = useState<OccupancyData | null>(null);
    const [todayRevenue, setTodayRevenue] = useState<TodayRevenue | null>(null);

    // silent: after a payment — the numbers refresh behind the open window, the screen stays (2026-10-24: the full
    // "loading" screen unmounted the deposit window with its "approved" message, then it opened again, empty)
    const fetchData = async (silent = false) => {
        try {
            if (!silent) setLoading(true);
            const [paymentsData, pendingData, depositsData, occData, todayRevData, pendingGiftCardsData, overviewData] = await Promise.all([
                apiFetch<DailyPayment[]>("/api/dashboard/daily-payments"),
                apiFetch<PendingPayment[]>("/api/dashboard/pending-payments"),
                apiFetch<PendingDeposit[]>("/api/appointments/pending-deposits").catch(() => []),
                apiFetch<OccupancyData>("/api/dashboard/occupancy").catch(() => null),
                apiFetch<TodayRevenue>("/api/dashboard/today-revenue").catch(() => null),
                apiFetch<PendingGiftCard[]>("/api/dashboard/pending-gift-cards").catch(() => []),
                apiFetch<Overview>("/api/dashboard/overview").catch(() => null),
            ]);
            setDailyPayments(paymentsData);
            setPendingPayments(pendingData);
            setPendingDeposits(depositsData);
            setOccupancy(occData);
            setTodayRevenue(todayRevData);
            setPendingGiftCards(pendingGiftCardsData);
            setOverview(overviewData);
        } catch {
            setError(tx("שגיאה בטעינת נתונים"));
        } finally {
            setLoading(false);
        }
    };

    const [sendingReminder, setSendingReminder] = useState<string | null>(null);

    const sendDepositReminder = async (id: string) => {
        setSendingReminder(id);
        try {
            await apiFetch(`/api/appointments/${id}/send-deposit-reminder`, { method: "POST" });
            setPendingDeposits(prev => prev.map(d =>
                d.appointment_id === id
                    ? { ...d, deposit_reminder_sent: true, deposit_reminder_sent_at: new Date().toISOString() }
                    : d
            ));
        } catch (e) {
            alert((e as Error)?.message || tx("שגיאה בשליחת תזכורת"));
        } finally {
            setSendingReminder(null);
        }
    };

    const waiveDeposit = async (id: string) => {
        setWaivingDeposit(id);
        try {
            await apiFetch(`/api/appointments/${id}/waive-deposit`, { method: "POST" });
            setPendingDeposits(prev => prev.filter(d => d.appointment_id !== id));
            toast.success(tx("התור אושר בלי מקדמה"));
        } catch (e) {
            alert((e as Error)?.message || tx("שגיאה"));
        } finally {
            setWaivingDeposit(null);
        }
    };

    const openDepositCashier = (d: { appointment_id: string; deposit_amount_cents: number; client_name: string;
                                    payment_proof_url?: string | null; payment_sent_at?: string | null }) => {
        setDepositCashier({ appointmentId: d.appointment_id, amountCents: d.deposit_amount_cents, clientName: d.client_name,
                            proofUrl: d.payment_proof_url, reportedAt: d.payment_sent_at });
    };

    useEffect(() => { fetchData(); }, []);

    // a part of this screen — "#leads", "#viki", "#payment-requests" (ויקי's buttons, her notices, the push about a
    // paid link; lib/sectionLinks), or one of the widgets' buttons: open it and scroll to it
    const hashDone = useRef(false);
    const openSection = useCallback((id: string) => {
        if (id === "leads") { setLeadsOpen(true); remember(LEADS_OPEN_KEY, true); }
        else if (id === "viki") setVikiOpen(true);
        else if (id === "daily-report") { setDailyOpen(true); remember(DAILY_OPEN_KEY, true); }
        else if (id === "occupancy") setOccupancyOpen(true);
        else if (ACTION_TARGETS.includes(id)) setActionsOpen(true);
        setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    }, []);
    useEffect(() => {
        if (loading) return;
        const id = window.location.hash.slice(1);
        if (id && !hashDone.current) { hashDone.current = true; setTimeout(() => openSection(id), 0); }
        const follow = (e: Event) => openSection((e as CustomEvent<string>).detail);
        window.addEventListener(SECTION_EVENT, follow);
        return () => window.removeEventListener(SECTION_EVENT, follow);
    }, [loading, openSection]);

    const countLinks = useCallback((open: number, reported: number) => setPayLinks({ open, reported }), []);
    const handlePaymentSuccess = () => { setIsPaymentModalOpen(false); toast.success(tx("✅ התשלום אושר בהצלחה!")); fetchData(true); };

    const today = new Date().toLocaleDateString(intl(), { weekday: "short", day: "numeric", month: "long", year: "numeric" });
    const header = {
        title: (
            <span className="flex items-center gap-2">
                <House className="h-5 w-5 shrink-0 text-blue-600" strokeWidth={ICON_STROKE} aria-hidden />
                <span className="text-xl font-black">{tx("לוח בקרה")}</span>
            </span>
        ),
        titleAction: (
            <span className="ms-2 hidden lg:inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-[var(--surface)] px-3 py-1 text-sm text-[var(--foreground-muted)]">
                <CalendarDays className="h-4 w-4" strokeWidth={ICON_STROKE} aria-hidden />{today}
            </span>
        ),
    };

    if (loading) return (
        <RequireAuth><AppShell title={header.title} titleAction={header.titleAction}>
            <div className="space-y-4" aria-busy="true" aria-label={tx("טוען")}>
                <Skeleton className="-mx-5 -mt-5 h-36 rounded-none" />
                <div className="-mt-12 grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 relative">
                    {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-[124px] bg-slate-200/80" />)}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {[0, 1, 2].map(i => <Skeleton key={i} className="h-[340px]" />)}
                </div>
            </div>
        </AppShell></RequireAuth>
    );

    if (error) return (
        <RequireAuth><AppShell title={header.title} titleAction={header.titleAction}>
            <div className="bg-red-50 text-red-600 p-4 rounded-xl">{error}</div>
        </AppShell></RequireAuth>
    );

    // what waits for the owner — one row for each kind, its button opens the full list below
    const depositsSum = pendingDeposits.reduce((s, d) => s + (d.deposit_amount_cents || 0), 0);
    const depositsReported = pendingDeposits.filter(d => d.payment_sent_at).length;
    const clients = (n: number) => (n === 1 ? tx("לקוח אחד") : tx("{0} לקוחות", { 0: n }));
    const actions: ActionRow[] = [];
    if (pendingDeposits.length) actions.push({
        key: "deposits", icon: Wallet, tone: "rose", title: tx("מקדמות לאישור"), button: tx("טפל עכשיו"), target: "pending-deposits",
        sub: `${clients(pendingDeposits.length)} — ${ils(depositsSum)}${depositsReported ? tx(" · {0} דיווחו ששילמו", { 0: depositsReported }) : ""}`,
    });
    if (pendingPayments.length) actions.push({
        key: "reports", icon: TriangleAlert, tone: "amber", title: tx("דיווחי תשלום לאישור"), button: tx("טפל עכשיו"), target: "payment-reports",
        sub: tx("{0} סימנו \"שילמתי\"", { 0: clients(pendingPayments.length) }),
    });
    if (payLinks.open) actions.push({
        key: "links", icon: Link2, tone: "sky", title: tx("קישורים לתשלום"), button: tx("טפל עכשיו"), target: "payment-requests",
        sub: payLinks.reported
            ? tx("{0} פתוחים · {1} דיווחו ששילמו", { 0: payLinks.open, 1: payLinks.reported })
            : (payLinks.open === 1 ? tx("קישור אחד מחכה לתשלום") : tx("{0} קישורים מחכים לתשלום", { 0: payLinks.open })),
    });
    if (pendingGiftCards.length) actions.push({
        key: "gifts", icon: Gift, tone: "amber", title: tx("גיפט קארד לאישור תשלום"), button: tx("טפל עכשיו"), target: "pending-gift-cards",
        sub: `${pendingGiftCards.length === 1 ? tx("הזמנה אחת") : tx("{0} הזמנות", { 0: pendingGiftCards.length })} — ${ils(pendingGiftCards.reduce((s, g) => s + g.amount_ils * 100, 0))}`,
    });

    const occ = occupancy?.this_week;
    const fillChange = occupancy ? occupancy.this_week.percent - occupancy.last_week.percent : null;

    return (
        <RequireAuth>
            <AppShell title={header.title} titleAction={header.titleAction}>
                <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300">

                    <Welcome firstName={overview?.first_name || ""} coverUrl={overview?.cover_url || null} />

                    {/* ── the four figures — over the greeting's lower edge ── */}
                    <div className="relative -mt-12 sm:-mt-14 grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
                        <KpiCard title={tx("הכנסות החודש")} tone="green" icon={Coins}
                            value={overview ? ils(overview.revenue.month_cents) : "—"}
                            change={<Change pct={overview?.revenue.month_change_pct} label={tx("לעומת אותם ימים בחודש הקודם")} />} />
                        <KpiCard title={tx("תפוסת היומן")} tone="orange" icon={ChartPie}
                            value={occ ? `${occ.percent}%` : "—"} onOpen={occupancy ? () => openSection("occupancy") : undefined}
                            openLabel={tx("היום, השבוע והחודש")}
                            change={occupancy
                                ? <Change pct={fillChange} label={tx("לעומת {0}% בשבוע שעבר", { 0: occupancy.last_week.percent })} />
                                : <Change pct={null} label="" />} />
                        <KpiCard title={tx("תורים היום")} tone="blue" icon={CalendarClock}
                            value={overview ? overview.appointments.today_count : "—"} onOpen={() => router.push("/calendar")}
                            openLabel={tx("ליומן")}
                            change={<Change pct={overview?.appointments.today_change_pct} label={tx("לעומת אתמול")} />} />
                        <KpiCard title={tx("לידים חדשים")} tone="purple" icon={UsersRound}
                            value={overview ? overview.leads.last_7 : "—"} onOpen={() => openSection("leads")}
                            openLabel={tx("ללידים")}
                            change={<Change pct={overview?.leads.last_7_change_pct} label={tx("ב-7 ימים, לעומת השבוע שלפני")} />} />
                    </div>

                    {/* ── Setting the business up — until it's done ── */}
                    <SetupChecklist />

                    {/* ── the widgets — the mockup's order on a wide screen; on a phone what needs doing comes first ── */}
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
                        {/* not for someone who may not see the money — then no empty place is left for her; as tall as
                            what she has to say (no big empty blue card — the owner, 2026-12-18) */}
                        {!viki.hidden && (
                            <div className="order-3 xl:order-none flex flex-col md:self-start [&>section]:flex-1">
                                <VikiInsights viki={viki} onFull={() => openSection("viki")} />
                            </div>
                        )}
                        <div className="order-4 xl:order-none flex [&>section]:flex-1">
                            <RevenueChart monthDays={overview?.revenue.month_days ?? []} days30={overview?.revenue.days ?? []}
                                total30={overview?.revenue.last_30_cents ?? 0} change30={overview?.revenue.last_30_change_pct ?? null} />
                        </div>
                        {/* a free day — a short card, not a big empty one */}
                        <div className={`order-1 xl:order-none flex flex-col [&>section]:flex-1 ${overview?.appointments.today.length ? "" : "md:self-start"}`}>
                            <TodayAppointments list={overview?.appointments.today ?? []} />
                        </div>
                        <div className="order-6 xl:order-none flex [&>section]:flex-1">
                            <BizFindExposureCard />
                        </div>
                        <div className="order-2 xl:order-none flex [&>section]:flex-1">
                            <Widget title={tx("פעולות שדורשות טיפול ({0})", { 0: actions.length })} icon={BellRing}>
                                <PendingActionRows rows={actions} onOpen={openSection} />
                            </Widget>
                        </div>
                        <div className="order-5 xl:order-none flex [&>section]:flex-1">
                            <RecentLeads leads={overview?.leads.recent ?? []} unseen={newLeads} onAll={() => openSection("leads")} />
                        </div>
                    </div>

                    {/* ── everything the screen always had, in parts that open and close — 12px apart ── */}
                    <div className="space-y-3">
                    {/* what waits — every list with every action; kept in the page while closed (the payment links' window
                        keeps its state, and their count reaches the widget above) */}
                    <div hidden={actions.length === 0}>
                        <DashSection id="actions" title={tx("פעולות שדורשות טיפול — פירוט")} icon={BellRing} keepMounted
                            open={actionsOpen} onToggle={() => setActionsOpen(o => !o)}
                            hint={tx("מקדמות, דיווחי תשלום, קישורים לתשלום וגיפט קארד — עם כל הפעולות")}>
                            <div className="divide-y divide-slate-200">
                                <DepositsList deposits={pendingDeposits} onApprove={openDepositCashier}
                                    onReminder={sendDepositReminder} sendingReminder={sendingReminder}
                                    onWaive={waiveDeposit} waiving={waivingDeposit} />
                                <PaymentReportsList reports={pendingPayments} onChanged={() => fetchData(true)} />
                                <div className="p-3 sm:p-4 empty:hidden"><PaymentRequestsCard onCount={countLinks} /></div>
                                <GiftCardsList cards={pendingGiftCards} />
                            </div>
                        </DashSection>
                    </div>

                    {/* ── The daily collection report ── */}
                    <DashSection id="daily-report" title={tx("דוח גבייה יומי — ") + new Date().toLocaleDateString(intl())} icon={Receipt}
                        open={dailyOpen} onToggle={() => { setDailyOpen(o => { remember(DAILY_OPEN_KEY, !o); return !o; }); }}
                        hint={todayRevenue
                            ? tx("נגבה היום {0} · {1}", { 0: ils(todayRevenue.total_today_cents),
                                1: dailyPayments.length === 1 ? tx("תור אחד") : tx("{0} תורים", { 0: dailyPayments.length }) })
                            : tx("ניהול תשלומים לתורים של היום")}>
                        <DailyReport dailyPayments={dailyPayments} todayRevenue={todayRevenue}
                            onRecordPayment={p => { setSelectedAppt(p); setIsPaymentModalOpen(true); }}
                            onApproveReported={openDepositCashier} />
                    </DashSection>

                    {/* ── The calendar's fill: today, this week, this month ── */}
                    {occupancy && (
                        <DashSection id="occupancy" title={tx("מילוי היומן")} icon={ChartPie}
                            open={occupancyOpen} onToggle={() => setOccupancyOpen(o => !o)}
                            hint={tx("היום, השבוע והחודש — כמה תורים, וכמה מזמן העבודה כבר תפוס")}>
                            <OccupancyDetails occupancy={occupancy} />
                        </DashSection>
                    )}

                    {/* ── ויקי's full analysis — her week, summary, what's ahead, every suggestion, her switch ── */}
                    {!viki.hidden && (
                        <DashSection id="viki" title={tx("הניתוח המלא של ויקי")} icon={Sparkles}
                            open={vikiOpen} onToggle={() => setVikiOpen(o => !o)}
                            hint={tx("סיכום השבוע, מה צפוי, וכל ההמלצות עם \"עשיתי\" ו\"לא רלוונטי\"")}>
                            <VikiCard viki={viki} />
                        </DashSection>
                    )}

                    {/* ── The leads ── */}
                    <DashSection id="leads" title={tx("לידים")} icon={Target}
                        open={leadsOpen} onToggle={() => { const next = !leadsOpen; setLeadsOpen(next); remember(LEADS_OPEN_KEY, next); }}
                        hint={tx("כל הלידים — סינון, מעקב, הפיכה ללקוח")}>
                        <LeadsContent heightClass="h-[560px]" />
                    </DashSection>
                    </div>
                </div>

                <PaymentModal
                    isOpen={isPaymentModalOpen}
                    onClose={() => setIsPaymentModalOpen(false)}
                    onSuccess={handlePaymentSuccess}
                    appointment={selectedAppt}
                />

                {/* ── Approving a deposit ── */}
                {depositCashier && (
                    <DepositConfirmModal deposit={depositCashier} onClose={() => setDepositCashier(null)}
                        onConfirmed={() => {
                            setPendingDeposits(prev => prev.filter(x => x.appointment_id !== depositCashier.appointmentId));
                            fetchData(true);
                        }} />
                )}
            </AppShell>
        </RequireAuth>
    );
}
