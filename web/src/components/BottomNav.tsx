"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, X } from "lucide-react";
import { getCurrentUserRole } from "@/lib/api";
import { WORKER_PERMS_EVENT, workerPerms } from "@/lib/workerPerms";
import { destinationsFor, isCurrent } from "@/lib/navigation";
import { ICON_STROKE } from "@/lib/design";
import { useLang } from "./LanguageProvider";
import { useBackButtonClose } from "@/lib/backButtonStack";
import { useNewLeadsCount } from "@/lib/useNewLeadsCount";
import BusinessTiles from "./BusinessTiles";

// The phone's bottom bar (BizControl 2.0, Phase 2): its destinations from lib/navigation — the same list and the same
// rules as the computer's side menu (they had their own and drifted), in the bar's own order (לוח בקרה took the "+"'s
// place — the owner, 2026-10-15). The design system's look: the icon over a short word, the screen you're on in the
// brand's colour. "ניהול עסק" opens the business's tools (components/BusinessTiles) — the owner's and the managers'.

/** pendingDeposits: deposits waiting to be approved — לוח בקרה's number, as on the computer's side menu;
 *  showTeam: the business has workers besides the owner, and this user manages them; modules: the plan's modules —
 *  the side menu's own answer (AppShell), so both follow one rule */
export default function BottomNav({ pendingDeposits = 0, showTeam = false, modules = null }: {
    pendingDeposits?: number; showTeam?: boolean; modules?: Record<string, boolean> | null;
}) {
    const pathname = usePathname() || "";
    const [userRole] = useState(() => getCurrentUserRole());
    const isArtist = userRole === "artist" || userRole === "staff";
    const { t, tr, dir } = useLang();
    const newLeadsCount = useNewLeadsCount();
    // the page the sheet was opened on — moving to another page closes it
    const [openOn, setOpenOn] = useState<string | null>(null);
    const sheetOpen = openOn !== null && openOn === pathname;
    const close = () => setOpenOn(null);
    const [asked, setAsked] = useState(false);          // load the tools the first time the sheet opens
    useBackButtonClose(sheetOpen, close);

    // a worker: their calendar and shifts, and the till / clients when the owner opened them (lib/workerPerms)
    const [perms, setPerms] = useState(workerPerms);
    useEffect(() => {
        const sync = () => setPerms(workerPerms());
        window.addEventListener(WORKER_PERMS_EVENT, sync);
        return () => window.removeEventListener(WORKER_PERMS_EVENT, sync);
    }, []);
    const navItems = destinationsFor({ worker: isArtist, perms, showTeam, modules }, "bar");

    // every page that isn't on the bar is reached through "ניהול עסק", so it lights up there
    const businessActive = !navItems.some(n => isCurrent(n, pathname));

    const item = (active: boolean) =>
        `relative flex flex-1 min-w-0 flex-col items-center justify-center gap-0.5 px-1 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-text ${
            active ? "text-brand-text" : "text-ink-muted"}`;

    return (
        <>
            {sheetOpen && (
                <div className="fixed inset-0 bg-ink/35 z-40 md:hidden" onClick={close} />
            )}

            {/* ניהול עסק — slides up */}
            {!isArtist && (
                <div
                    id="mobile-business-sheet"
                    dir={dir}
                    className={[
                        "fixed right-0 left-0 z-50 md:hidden max-h-[calc(100dvh-4rem-env(safe-area-inset-bottom,0px)-env(safe-area-inset-top,0px))] overflow-y-auto bg-surface rounded-t-dialog shadow-overlay transition-all duration-300 ease-out motion-reduce:transition-none",
                        sheetOpen ? "translate-y-0 opacity-100" : "translate-y-full opacity-0 pointer-events-none",
                    ].join(" ")}
                    style={{ bottom: "calc(64px + env(safe-area-inset-bottom, 0px))" }}
                >
                    <div className="flex justify-center pt-3 pb-1">
                        <div className="w-10 h-1 bg-line-strong rounded-full" />
                    </div>
                    <div className="px-4 pt-2 pb-5">
                        <BusinessTiles key={openOn ?? "closed"} active={asked} onNavigate={close} />
                    </div>
                </div>
            )}

            <nav data-nav="bottom" aria-label={tr("ניווט")}
                dir={dir}
                className="fixed bottom-0 right-0 left-0 z-50 md:hidden bg-surface/95 backdrop-blur-md border-t border-line"
                style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
            >
                <div className="flex items-stretch h-16">
                    {navItems.map(d => {
                        const active = isCurrent(d, pathname);
                        return (
                            <Link key={d.href} href={d.href} aria-current={active ? "page" : undefined} className={item(active)}>
                                <span className="relative">
                                    <d.icon aria-hidden className="size-5.5" strokeWidth={active ? 2.1 : ICON_STROKE} />
                                    {d.href === "/dashboard" && pendingDeposits > 0 && (
                                        <span className="absolute -top-1.5 -start-2.5 min-w-4 h-4 px-1 rounded-full bg-warning text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-surface tabular-nums"
                                            aria-label={`${pendingDeposits} ${tr("מקדמות ממתינות לאישור")}`}>
                                            {pendingDeposits > 99 ? "99+" : pendingDeposits}
                                        </span>
                                    )}
                                    {d.href === "/dashboard" && newLeadsCount > 0 && (
                                        <span className="absolute -top-1 -end-1.5 size-2.5 rounded-full bg-danger ring-2 ring-surface" aria-label={tr("לידים חדשים")} />
                                    )}
                                </span>
                                <span className={`max-w-full truncate text-caption ${active ? "font-bold" : "font-semibold"}`}>{t(d.short)}</span>
                                {active && <span className="absolute bottom-0 inset-x-5 h-[3px] rounded-t-full bg-brand" aria-hidden />}
                            </Link>
                        );
                    })}

                    {/* ניהול עסק — the owner's and the managers' */}
                    {!isArtist && (
                        <button
                            type="button"
                            onClick={() => { setAsked(true); setOpenOn(sheetOpen ? null : pathname); }}
                            aria-expanded={sheetOpen}
                            aria-controls="mobile-business-sheet"
                            className={item(businessActive || sheetOpen)}
                        >
                            {sheetOpen
                                ? <X aria-hidden className="size-5.5" strokeWidth={2.1} />
                                : <Building2 aria-hidden className="size-5.5" strokeWidth={businessActive ? 2.1 : ICON_STROKE} />}
                            <span className={`max-w-full truncate text-caption ${businessActive || sheetOpen ? "font-bold" : "font-semibold"}`}>{t("nav_business")}</span>
                            {businessActive && !sheetOpen && <span className="absolute bottom-0 inset-x-5 h-[3px] rounded-t-full bg-brand" aria-hidden />}
                        </button>
                    )}
                </div>
            </nav>
        </>
    );
}
