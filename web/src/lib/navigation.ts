// Where the app's menus lead — one list for the computer's side menu and the phone's bottom bar (BizControl 2.0, Phase 2 —
// the two had their own lists and their own rules, and drifted: a module off still showed on the phone). Who sees what
// is unchanged (tests/sandbox/nav-contract): the owner and the managers — the business's screens (the workers center
// once there's a team); a worker — the calendar and their shifts, and what the owner opened to them (lib/workerPerms).
// The business's own tools are the other list (lib/businessSections — the "ניהול עסק" page and sheet).
import { CalendarClock, CalendarDays, LayoutDashboard, ShoppingCart, Target, Users, UsersRound, type LucideIcon } from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";
import type { WorkerPerm } from "@/lib/workerPerms";

export type Destination = {
    href: string;
    /** the side menu's name (Hebrew — said through tr) */
    label: string;
    /** the phone's short name (a translation key) */
    short: TranslationKey;
    icon: LucideIcon;
    /** the plan's module it belongs to — off, it isn't shown */
    module?: string;
    /** a worker reaches it when the owner opened this to them */
    perm?: WorkerPerm;
    /** a worker's own screen only (the management's is elsewhere) */
    workerOnly?: boolean;
    /** the management's, once the business has workers besides the owner */
    team?: boolean;
    /** not on the phone's bar */
    notOnPhone?: boolean;
    /** its place on the phone's bar (the side menu keeps the list's order) */
    phoneOrder: number;
    /** other paths it lights up on */
    alsoOn?: string[];
};

export const DESTINATIONS: Destination[] = [
    { href: "/dashboard", label: "לוח בקרה", short: "nav_dashboard", icon: LayoutDashboard, phoneOrder: 9 },
    { href: "/calendar", label: "יומן תורים", short: "nav_calendar", icon: CalendarDays, module: "calendar", phoneOrder: 0 },
    { href: "/pos", label: "קופה", short: "nav_pos", icon: ShoppingCart, module: "pos", perm: "pos", phoneOrder: 2 },
    { href: "/clients", label: "לקוחות", short: "nav_clients", icon: Users, module: "crm", perm: "clients", phoneOrder: 3, alsoOn: ["/wallet"] },
    { href: "/team", label: "מרכז העובדים", short: "nav_team", icon: UsersRound, team: true, phoneOrder: 4 },
    // a worker's leads — on the computer only, as before (it opens לוח בקרה, which a worker can't — a known gap, to decide)
    { href: "/leads", label: "לידים", short: "nav_leads", icon: Target, workerOnly: true, perm: "clients", notOnPhone: true, phoneOrder: 8 },
    { href: "/my-shifts", label: "המשמרות שלי", short: "nav_my_shifts", icon: CalendarClock, module: "attendance", workerOnly: true, phoneOrder: 1 },
];

export type Viewer = {
    worker: boolean;
    perms: Partial<Record<WorkerPerm, boolean>>;
    showTeam: boolean;
    /** the plan's modules (null — not known yet: nothing hidden for it) */
    modules: Record<string, boolean> | null;
};

/** What this user's menu shows — "side": the computer's side menu, "bar": the phone's bottom bar (in its own order) */
export function destinationsFor(v: Viewer, where: "side" | "bar"): Destination[] {
    const list = DESTINATIONS.filter(d => {
        const byRole = v.worker
            ? d.href === "/calendar" || (d.workerOnly && !d.perm) || (!!d.perm && !!v.perms[d.perm])
            : !d.workerOnly && (!d.team || v.showTeam);
        const byPlan = !d.module || !v.modules || v.modules[d.module] !== false;
        return byRole && byPlan && (where === "side" || !d.notOnPhone);
    });
    return where === "bar" ? [...list].sort((a, b) => a.phoneOrder - b.phoneOrder) : list;
}

/** Whether a destination is the screen being shown */
export function isCurrent(d: Destination, pathname: string): boolean {
    return [d.href, ...(d.alsoOn ?? [])].some(h => pathname === h || pathname.startsWith(h + "/"));
}
