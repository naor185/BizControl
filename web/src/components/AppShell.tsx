"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Building2, ChevronDown, Mail, MessageCircle, Eye, X, Nfc, LogOut, ShieldCheck } from "lucide-react";
import { apiFetch, clearToken, getCurrentUserRole, getToken, setToken } from "@/lib/api";
import { WORKER_PERMS_EVENT, rememberWorkerPerms, workerPerms } from "@/lib/workerPerms";
import { destinationsFor, isCurrent } from "@/lib/navigation";
import { Avatar, Button, IconButton } from "@/components/ui";
import { ICON_STROKE } from "@/lib/design";
import ClockWidget from "./ClockWidget";
import BottomNav from "./BottomNav";
import NotificationBell from "./NotificationBell";
import TourProvider, { TourButton } from "./tour/TourProvider";
import ToastContainer from "./ToastContainer";
import PullToRefresh from "./PullToRefresh";
import QuickWhatsAppModal from "./QuickWhatsAppModal";
import VerifyEmailGate from "./VerifyEmailGate";
import { useLang } from "./LanguageProvider";
import { LOCALES } from "@/lib/i18n";
import { Languages } from "lucide-react";
import { useNewLeadsCount } from "@/lib/useNewLeadsCount";
import PlanBar, { PLAN_BAR_HEIGHT, isTrialPlan, type PlanInfo } from "./PlanBar";
import VikiPopper from "./viki/VikiPopper";
import { registerForPushNotifications } from "@/lib/push";
import { recordVisit } from "@/lib/navHistory";

type Me = {
    id: string;
    studio_id: string;
    role: string;
    email?: string | null;
    display_name?: string | null;
    email_verified?: boolean;
    must_verify_email?: boolean;       // a business that signed up from 2026-12-03 on, not verified yet
};

// The menu's destinations and who sees them — lib/navigation (one list with the phone's bar, BizControl 2.0 Phase 2)
const TEAM_MENU_KEY = "bizcontrol_team_menu";
const TOP_BAR = "2.75rem";   // the height of each bar at the top of the header (h-11)

export default function AppShell({
    title,
    titleAction,
    children,
    fullBleed = false,
}: {
    title?: React.ReactNode;          // a string, or a title of its own (לוח בקרה: an icon and the name)
    titleAction?: React.ReactNode;
    children: React.ReactNode;
    fullBleed?: boolean;
}) {
    const pathname = usePathname();
    const router = useRouter();
    const { t, tr, locale, setLocale, adopt, dir } = useLang();
    const [langOpen, setLangOpen] = useState(false);

    const [me, setMe] = useState<Me | null>(null);
    const [planInfo, setPlanInfo] = useState<PlanInfo | null>(null);
    const [locations, setLocations] = useState<{ id: string; name: string; location_name: string; logo_url?: string; primary_color: string }[]>([]);
    const [switchingLocation, setSwitchingLocation] = useState(false);
    const [isImpersonating, setIsImpersonating] = useState(false);
    // a worker (artist/staff) reaches the calendar only (RequireAuth, and the server) — the menu shows them just that;
    // "ניהול עסק" is the owner's and the managers' (the owner, 2026-10-15)
    const [isWorker] = useState(() => ["artist", "staff"].includes(getCurrentUserRole() ?? ""));
    // …and what the owner opened to this worker — the till, clients and leads (lib/workerPerms, 2026-10-27)
    const [wPerms, setWPerms] = useState(workerPerms);
    useEffect(() => {
        const sync = () => setWPerms(workerPerms());
        window.addEventListener(WORKER_PERMS_EVENT, sync);
        return () => window.removeEventListener(WORKER_PERMS_EVENT, sync);
    }, []);
    const [pendingDepositsCount, setPendingDepositsCount] = useState(0);
    // "מרכז העובדים" in the menu — for who manages the team, once there are workers besides the owner; remembered on
    // this device so it doesn't blink in on each screen
    const [showTeam, setShowTeam] = useState(() => { try { return localStorage.getItem(TEAM_MENU_KEY) === "1"; } catch { return false; } });
    const newLeadsCount = useNewLeadsCount();
    const [enabledModules, setEnabledModules] = useState<Record<string, boolean> | null>(null);
    const [showWaModal, setShowWaModal] = useState(false);
    const [verifyState, setVerifyState] = useState<"idle" | "sending" | "sent" | "error">("idle");
    // With the barcode clock: a worker with appointments today who hasn't clocked in is asked to scan it at the door
    // (owner, 2026-10-13) — checked on opening and whenever the app comes back to the front (after touching it)
    const [clockInNeeded, setClockInNeeded] = useState(false);
    useEffect(() => {
        const check = () => apiFetch<{ clock_in_needed?: boolean }>("/api/staff/clock-status")
            .then(r => setClockInNeeded(!!r.clock_in_needed)).catch(() => {});
        check();
        const onShow = () => { if (document.visibilityState === "visible") check(); };
        document.addEventListener("visibilitychange", onShow);
        return () => document.removeEventListener("visibilitychange", onShow);
    }, []);
    // The e-mail banner can be put away until the next visit — it sits in the header now, always on screen
    const [verifyHidden, setVerifyHidden] = useState(false);
    useEffect(() => {
        try { setVerifyHidden(sessionStorage.getItem("biz_verify_hidden") === "1"); } catch { /* shown */ }
    }, []);
    const hideVerify = () => {
        setVerifyHidden(true);
        try { sessionStorage.setItem("biz_verify_hidden", "1"); } catch { /* hidden for this page only */ }
    };

    const resendVerification = async () => {
        setVerifyState("sending");
        try {
            await apiFetch("/api/auth/resend-verification", { method: "POST" });
            setVerifyState("sent");
        } catch {
            setVerifyState("error");
        }
    };

    useEffect(() => {
        if (typeof window !== "undefined") {
            setIsImpersonating(!!sessionStorage.getItem("admin_return"));
        }
    }, []);

    // The plan bar appears only on לוח בקרה, and only on the free trial — nowhere else.
    // The room it takes at the bottom is reserved only while it is shown.
    const showPlanBar = !!planInfo && pathname === "/dashboard" && isTrialPlan(planInfo);

    // "Back" appears on every screen that was reached from another screen of the app (desktop and
    // phone), and takes you to exactly where you were. It is hidden on the first screen of a session.
    const [canGoBack, setCanGoBack] = useState(false);
    useEffect(() => {
        setCanGoBack(recordVisit(pathname || ""));
    }, [pathname]);

    const handleReturnToAdmin = () => {
        const adminToken = sessionStorage.getItem("admin_token");
        if (adminToken) setToken(adminToken);
        sessionStorage.removeItem("admin_token");
        sessionStorage.removeItem("admin_return");
        router.replace("/admin");
    };

    useEffect(() => {
        (async () => {
            try {
                const token = getToken();
                if (!token) return;
                registerForPushNotifications(router);
                const [data, deposits, locs, mods, studioInfo, seats] = await Promise.all([
                    apiFetch<Me>("/api/auth/me"),
                    apiFetch<any[]>("/api/appointments/pending-deposits").catch(() => []),
                    apiFetch<any[]>("/api/locations").catch(() => []),
                    apiFetch<Record<string, boolean>>("/api/modules/me").catch(() => null),
                    apiFetch<PlanInfo>("/api/auth/studio-info").catch(() => null),
                    isWorker ? Promise.resolve(null) : apiFetch<{ used: number }>("/api/users/artists/seats").catch(() => null),
                ]);
                const team = !isWorker && !!(data as { permissions?: { team?: boolean } }).permissions?.team && (seats?.used ?? 0) > 1;
                setShowTeam(team);
                try { localStorage.setItem(TEAM_MENU_KEY, team ? "1" : "0"); } catch { /* fine */ }
                setMe(data);
                adopt((data as { locale?: string }).locale);     // the language kept in the account
                if (isWorker) rememberWorkerPerms((data as { worker_permissions?: Record<string, boolean> | null }).worker_permissions);
                setPendingDepositsCount(deposits.length);
                if (locs.length > 1) setLocations(locs);
                setEnabledModules(mods);
                if (studioInfo) setPlanInfo(studioInfo);
            } catch { /* silent */ }
        })();
    }, []);


    function logout() {
        clearToken();
        router.replace("/login");
    }

    const showVerifyBar = me?.email_verified === false && !verifyHidden;
    const topBars = (showVerifyBar ? 1 : 0) + (isImpersonating ? 1 : 0) + (clockInNeeded ? 1 : 0);

    // a new business works only once its e-mail is verified — nothing but the code screen until then (the owner,
    // 2026-12-03); the platform's team looking in as the business isn't stopped
    if (me?.must_verify_email && !isImpersonating) {
        return (
            <VerifyEmailGate
                email={me.email}
                onVerified={() => setMe(m => m && { ...m, email_verified: true, must_verify_email: false })}
                onLogout={logout}
            />
        );
    }

    return (
        <TourProvider>
        <div className="app-shell min-h-screen bg-canvas" dir={dir}>
            <div className="flex">
                {/* Sidebar — the design system's side menu (BizControl 2.0, Phase 2): white, a fine border, the screen
                    you're on in the brand's soft tint; its destinations from lib/navigation (one list with the phone's bar) */}
                <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 md:start-0 bg-surface border-e border-line z-20">
                    {/* Logo */}
                    <div className="px-4 py-4 flex items-center justify-center border-b border-line">
                        <img src="/logo.png" alt="BizControl" className="w-full max-w-40 h-auto object-contain" />
                    </div>

                    {/* Nav */}
                    <nav aria-label={tr("תפריט ראשי")} className="flex-1 p-2.5 space-y-0.5 overflow-y-auto">
                        {destinationsFor({ worker: isWorker, perms: wPerms, showTeam, modules: enabledModules }, "side").map(item => {
                            const active = isCurrent(item, pathname || "");
                            const badge = item.href === "/dashboard" ? pendingDepositsCount + newLeadsCount : 0;
                            const Icon = item.icon;
                            return (
                                <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
                                    className={`flex min-h-11 items-center gap-3 rounded-control px-3 text-body font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-text ${
                                        active ? "bg-brand-soft text-brand-text" : "text-ink-muted hover:bg-surface-muted hover:text-ink"}`}>
                                    <Icon className="h-5 w-5 shrink-0" strokeWidth={active ? 2 : ICON_STROKE} aria-hidden />
                                    <span className="flex-1 truncate">{tr(item.label)}</span>
                                    {badge > 0 && (
                                        <span className="min-w-5 h-5 px-1.5 rounded-full bg-warning text-white text-caption font-bold flex items-center justify-center tabular-nums">
                                            {badge}
                                        </span>
                                    )}
                                </Link>
                            );
                        })}

                        {/* Business Management — the owner's and the managers' tools, all in one place */}
                        {!isWorker && (<>
                            <div className="px-3 pt-4 pb-1.5 text-caption font-bold tracking-wide text-ink-subtle">{tr("עסק")}</div>
                            <Link href="/business" aria-current={pathname.startsWith("/business") ? "page" : undefined}
                                className={`flex min-h-11 items-center gap-3 rounded-control px-3 text-body font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-text ${
                                    pathname.startsWith("/business") ? "bg-brand-soft text-brand-text" : "text-ink-muted hover:bg-surface-muted hover:text-ink"}`}>
                                <Building2 className="h-5 w-5 shrink-0" strokeWidth={pathname.startsWith("/business") ? 2 : ICON_STROKE} aria-hidden />
                                <span className="flex-1 text-start">{tr("ניהול עסק")}</span>
                            </Link>
                        </>)}
                    </nav>

                    {/* Bottom: lang + user + logout */}
                    <div className="p-3 border-t border-line space-y-2">
                        {/* Language */}
                        <div className="relative">
                            <button type="button" onClick={() => setLangOpen(o => !o)} aria-expanded={langOpen}
                                className="w-full flex min-h-10 items-center justify-between rounded-control border border-line px-3 text-small text-ink hover:bg-surface-muted transition-colors">
                                <span className="flex items-center gap-2">
                                    <Languages className="w-4 h-4 text-ink-muted" strokeWidth={ICON_STROKE} aria-hidden />
                                    <span>{LOCALES.find(l => l.code === locale)?.label}</span>
                                </span>
                                <ChevronDown className="w-4 h-4 text-ink-subtle" aria-hidden />
                            </button>
                            {langOpen && (
                                <div className="absolute bottom-full mb-1 w-full overflow-hidden rounded-card border border-line bg-surface shadow-overlay z-50">
                                    {LOCALES.map(l => (
                                        <button key={l.code} type="button" onClick={() => { setLocale(l.code); setLangOpen(false); }}
                                            className={`w-full text-start px-4 min-h-10 text-small hover:bg-surface-muted transition-colors ${locale === l.code ? "font-bold text-brand-text" : "text-ink"}`}>
                                            {l.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* User row */}
                        <div className="flex items-center gap-2.5 px-1 py-1">
                            <Avatar name={me?.display_name || me?.email || "?"} size="sm" />
                            <div className="flex-1 min-w-0">
                                <div className="text-small font-semibold text-ink truncate" dir="auto">{me?.display_name || me?.email || "—"}</div>
                                <div className="text-caption text-ink-muted">{me?.role || "owner"}</div>
                            </div>
                        </div>

                        {/* Location switcher — shown when studio has multiple branches */}
                        {locations.length > 1 && (
                            <div className="w-full">
                                <div className="text-caption text-ink-muted mb-1 px-1">{tr("החלף סניף")}</div>
                                <div className="flex flex-col gap-1">
                                    {locations.map(loc => (
                                        <button key={loc.id} type="button" disabled={switchingLocation}
                                            onClick={async () => {
                                                setSwitchingLocation(true);
                                                try {
                                                    const res = await apiFetch<{ access_token: string }>(`/api/locations/switch/${loc.id}`, { method: "POST" });
                                                    setToken(res.access_token);
                                                    window.location.href = "/dashboard";
                                                } catch { }
                                                finally { setSwitchingLocation(false); }
                                            }}
                                            className="w-full flex min-h-9 items-center gap-2 rounded-control border border-line bg-surface hover:bg-surface-muted text-small px-2 font-medium text-ink transition-colors text-start">
                                            {loc.logo_url
                                                ? <img src={loc.logo_url} alt="" className="w-5 h-5 rounded-md object-cover" />
                                                : <Building2 className="w-5 h-5 p-0.5 rounded-md text-ink-muted" style={{ background: loc.primary_color + "33" }} aria-hidden />}
                                            <span className="truncate">{loc.location_name}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {me?.role === "superadmin" && (
                            <Link href="/admin"
                                className="w-full flex min-h-10 items-center justify-center gap-2 rounded-control bg-ink text-white text-small font-semibold hover:bg-ink/90 transition-colors">
                                <ShieldCheck className="w-4 h-4" aria-hidden />
                                <span>{tr("פאנל ניהול")}</span>
                            </Link>
                        )}
                        <Button variant="secondary" size="sm" block onClick={logout}>{t("logout")}</Button>
                    </div>
                </aside>

                {/* Main content */}
                <div className="flex-1 md:ps-60">
                    {/* Topbar — the design system's (Phase 2): white, a fine line under it, the screen's name, its back way,
                        and the always-there tools at the end */}
                    <header
                        className="sticky top-0 z-10 bg-surface/95 backdrop-blur-sm border-b border-line"
                        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
                    >
                        {/* The bars at the top live in the header, below the phone's clock and battery — at the top of the
                            page they sat under them and their button couldn't be tapped (the owner, 2026-10-12). One line
                            each, TOP_BAR high, so a full-screen page (the calendar) still fits. */}
                        {showVerifyBar && me && (
                            <div className="bg-warning-soft text-warning border-b border-warning/20 text-small font-semibold px-3 sm:px-4 h-11 flex items-center gap-2">
                                <Mail className="w-4 h-4 shrink-0" aria-hidden />
                                <span className="flex-1 min-w-0 truncate">
                                    <span className="sm:hidden">{tr("המייל שלך עוד לא אומת")}</span>
                                    <span className="hidden sm:inline">{tr("אמת את כתובת המייל שלך ({email}) כדי לקבל עדכונים ותזכורות.", { email: me.email ?? "" })}</span>
                                </span>
                                {verifyState === "sent" ? (
                                    <span className="px-3 py-1 rounded-control bg-surface text-caption font-bold shrink-0">{tr("נשלח מייל אימות")}</span>
                                ) : (
                                    <button type="button" onClick={resendVerification} disabled={verifyState === "sending"}
                                        className="bg-surface text-warning border border-warning/25 px-3 min-h-8 rounded-control text-caption font-bold hover:bg-white transition-colors shrink-0 disabled:opacity-60">
                                        {tr(verifyState === "sending" ? "שולח…" : verifyState === "error" ? "נסה שוב" : "שלח אימות")}
                                    </button>
                                )}
                                <button type="button" onClick={hideVerify} aria-label={tr("הסתר עד הכניסה הבאה")}
                                    className="w-8 h-8 -me-1 flex items-center justify-center rounded-control hover:bg-warning/10 shrink-0">
                                    <X className="w-4 h-4" aria-hidden />
                                </button>
                            </div>
                        )}
                        {clockInNeeded && (
                            <div role="alert" className="bg-info-soft text-info border-b border-info/15 text-small font-semibold px-3 sm:px-4 h-11 flex items-center gap-2">
                                <Nfc className="w-4 h-4 shrink-0" aria-hidden />
                                <span className="flex-1 min-w-0 truncate">
                                    <span className="sm:hidden">{tr("יש לך תורים היום — סרוק/י את הברקוד שבכניסה")}</span>
                                    <span className="hidden sm:inline">{tr("יש לך תורים היום ועוד לא החתמת כניסה — סרוק/י את הברקוד שבכניסה (או הצמד/י את הטלפון למדבקה).")}</span>
                                </span>
                            </div>
                        )}
                        {/* the platform's team looking in as the business — unmistakable, on every screen */}
                        {isImpersonating && (
                            <div className="bg-warning text-white text-small font-bold px-3 sm:px-4 h-11 flex items-center gap-2">
                                <Eye className="w-4 h-4 shrink-0" aria-hidden />
                                <span className="flex-1 min-w-0 truncate">{tr("מצב צפייה — אתה רואה את המערכת כבעל העסק")}</span>
                                <button type="button" onClick={handleReturnToAdmin}
                                    className="bg-white text-warning px-3 min-h-8 rounded-control text-caption font-bold hover:bg-white/90 transition-colors shrink-0">
                                    {tr("חזור לאדמין")}
                                </button>
                            </div>
                        )}
                        <div className="h-14 px-4 md:px-6 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0">
                                {canGoBack && (
                                    <Button variant="secondary" size="sm" onClick={() => router.back()} aria-label={t("login_2fa_back")}
                                        className="rounded-full px-3">
                                        {dir === "rtl" ? <ArrowRight aria-hidden /> : <ArrowLeft aria-hidden />}
                                        {t("login_2fa_back")}
                                    </Button>
                                )}
                                {title && <h1 className="text-heading font-bold text-ink truncate">{typeof title === "string" ? tr(title) : title}</h1>}
                                {titleAction}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                                <IconButton label={tr("שלח וואטסאפ")} size="icon-sm" variant="quiet" onClick={() => setShowWaModal(true)}
                                    className="rounded-full text-success hover:bg-success-soft hover:text-success">
                                    <MessageCircle strokeWidth={ICON_STROKE} />
                                </IconButton>
                                <ClockWidget />
                                {/* the business's bell — the owner's and the managers' (api/notification_routes) */}
                                {!isWorker && <NotificationBell />}
                                <TourButton />
                                <div className="hidden sm:flex items-center gap-2 ps-1">
                                    <Avatar name={me?.display_name || me?.email || "?"} size="sm" />
                                    <div className="text-small">
                                        <span className="text-ink-muted">{tr("שלום, ")}</span>
                                        <span className="font-semibold text-ink" dir="auto">{me?.display_name || me?.email || tr("מנהל")}</span>
                                    </div>
                                </div>
                                <Button variant="quiet" size="sm" onClick={logout} className="hidden md:inline-flex">{t("logout")}</Button>
                                {/* a worker on a phone has no side menu and no "ניהול עסק" sheet (where the owner's
                                    sign-out is) — the sign-out is here, on their main screen (the owner, 2026-12-03) */}
                                {isWorker && (
                                    <IconButton label={t("logout")} size="icon-sm" variant="secondary" onClick={logout} className="md:hidden rounded-full">
                                        <LogOut />
                                    </IconButton>
                                )}
                            </div>
                        </div>
                    </header>

                    {/* A full-screen page (the calendar, the till) is the screen less the header, its bars and — on a
                        phone — the bottom bar with the home bar under it; it used to run on under the bottom bar.
                        Every other page: the design system's page margins — 16px on a phone, 24px on a computer */}
                    <main
                        className={fullBleed
                            ? "overflow-hidden flex flex-col h-[calc(100dvh-3.5rem-env(safe-area-inset-top,0px)-var(--top-bars)-var(--plan-bar)-4rem-env(safe-area-inset-bottom,0px))] md:h-[calc(100dvh-3.5rem-env(safe-area-inset-top,0px)-var(--top-bars)-var(--plan-bar))]"
                            : showPlanBar ? "px-4 py-5 md:px-6 md:py-6 pb-40 md:pb-16" : "px-4 py-5 md:px-6 md:py-6 pb-28 md:pb-6"}
                        style={fullBleed ? { "--top-bars": `calc(${topBars} * ${TOP_BAR})`, "--plan-bar": showPlanBar ? PLAN_BAR_HEIGHT : "0px" } as React.CSSProperties : undefined}
                    >{children}</main>
                </div>
            </div>

            {planInfo && showPlanBar && <PlanBar info={planInfo} />}
            {/* ויקי pops in from the side when something happens — the owner's and the managers' who see the money */}
            {!isWorker && <VikiPopper />}
            <BottomNav pendingDeposits={pendingDepositsCount} showTeam={showTeam} modules={enabledModules} />
            <PullToRefresh />
            <ToastContainer />

            {showWaModal && (
                <QuickWhatsAppModal onClose={() => setShowWaModal(false)} />
            )}
        </div>
        </TourProvider>
    );
}
