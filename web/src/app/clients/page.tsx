"use client";
import NewClientForm from "@/components/NewClientForm";
import PlanLock from "@/components/PlanLock";
import { toast } from "@/lib/toast";
import { useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import ClientsTabs from "@/components/ClientsTabs";
import LuckyClubCard from "@/components/lucky/LuckyClubCard";
import { apiFetch } from "@/lib/api";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, Ban, BellOff, Cake, Crown, Link2, Medal, PartyPopper, PenLine, RefreshCw, Search, Sparkles, Star } from "lucide-react";

import { tx, intl } from "@/lib/i18n";
type Client = {
    id: string;
    full_name?: string | null;
    phone?: string | null;
    email?: string | null;
    created_at?: string;
    is_club_member?: boolean;
    birth_date?: string | null;
    receives_marketing?: boolean;
};

type ClubMember = {
    id: string;
    full_name: string;
    phone: string | null;
    points: number;
    joined_at: string | null;
    birth_date: string | null;
    source: "landing" | "manual";
};

type ClubStats = {
    total: number;
    this_month: number;
    via_landing: number;
    via_manual: number;
    members: ClubMember[];
};

type LeaderboardEntry = {
    id: string; full_name: string; phone: string | null;
    is_club_member: boolean; loyalty_points: number;
    visit_count?: number; total_paid_cents?: number;
};
type Leaderboard = { top_visitors: LeaderboardEntry[]; top_payers: LeaderboardEntry[] };

type LoyaltyStats = {
    total_points_awarded: number;
    total_points_redeemed: number;
    total_points_redeemed_ils: number;
    total_outstanding_points: number;
    total_outstanding_ils: number;
    clients_with_points: number;
};

const MONTHS = [tx("ינואר"),tx("פברואר"),tx("מרץ"),tx("אפריל"),tx("מאי"),tx("יוני"),tx("יולי"),tx("אוגוסט"),tx("ספטמבר"),tx("אוקטובר"),tx("נובמבר"),tx("דצמבר")];

type MemberSortKey = "points" | "birthday" | "joined" | "name";
// the first click shows what the owner usually wants first: most points, the nearest birthday, the newest member
const FIRST_DIR: Record<MemberSortKey, "asc" | "desc"> = { points: "desc", birthday: "asc", joined: "desc", name: "asc" };
const MEMBER_SORTS: { value: string; label: string }[] = [
    { value: "", label: tx("מיון: ללא") },
    { value: "points:desc", label: tx("הכי הרבה נקודות") },
    { value: "points:asc", label: tx("הכי מעט נקודות") },
    { value: "birthday:asc", label: tx("יום הולדת הכי קרוב") },
    { value: "birthday:desc", label: tx("יום הולדת הכי רחוק") },
    { value: "joined:desc", label: tx("הצטרפו לאחרונה") },
    { value: "joined:asc", label: tx("הצטרפו ראשונים") },
    { value: "name:asc", label: tx("שם (א–ת)") },
    { value: "name:desc", label: tx("שם (ת–א)") },
];

/** Days from today to the next birthday (0 = today); null with no birth date. */
function daysToBirthday(birthDate: string | null): number | null {
    if (!birthDate) return null;
    const [, m, d] = birthDate.slice(0, 10).split("-").map(Number);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const at = (year: number) => {
        const day = new Date(year, m - 1, d);
        return day.getMonth() === m - 1 ? day : new Date(year, 1, 28);   // 29 Feb in a year without one → 28 Feb
    };
    let next = at(today.getFullYear());
    if (next < today) next = at(today.getFullYear() + 1);
    return Math.round((next.getTime() - today.getTime()) / 86_400_000);
}

function PageInner() {
    const searchParams = useSearchParams();
    const tab: "all" | "club" = searchParams.get("tab") === "club" ? "club" : "all";
    // "לקוח חדש" from the calendar (/clients?create=1) opens the form straight away
    const [isModalOpen, setIsModalOpen] = useState(() => searchParams.get("create") === "1");

    // ── All clients state ──
    const [items, setItems] = useState<Client[]>([]);
    const [trueCounts, setTrueCounts] = useState<{ total: number; club_members: number } | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState<"all" | "regular" | "club">("all");
    const [birthdayMonth, setBirthdayMonth] = useState<number | "all">("all");
    const [search, setSearch] = useState("");
    const [deletingClientId, setDeletingClientId] = useState<string | null>(null);

    // ── Club state ──
    const [clubStats, setClubStats] = useState<ClubStats | null>(null);
    const [loyaltyStats, setLoyaltyStats] = useState<LoyaltyStats | null>(null);
    const [leaderboard, setLeaderboard] = useState<Leaderboard | null>(null);
    const [leaderTab, setLeaderTab] = useState<"payers" | "visitors">("payers");
    const [clubLoading, setClubLoading] = useState(false);
    const [clubSearch, setClubSearch] = useState("");
    const [sourceFilter, setSourceFilter] = useState<"all" | "landing" | "manual">("all");
    const [memberSort, setMemberSort] = useState<{ key: MemberSortKey; dir: "asc" | "desc" } | null>(null);

    // ── Birthday coupon status ──
    type BirthdayClient = {
        client_id: string; full_name: string; phone: string | null;
        birth_date: string | null; birth_day: number | null;
        is_club_member: boolean; may_receive_marketing: boolean;
        coupon_code: string | null; coupon_status: string; coupon_discount: number | null;
        coupon_expires_at: string | null; redeemed_at: string | null;
        message_sent: boolean; message_status: string | null;
        send_from: string; send_until: string;   // the days the birthday message goes out on (the studio's choice)
    };
    const now = new Date();
    const [bdMonth, setBdMonth] = useState(now.getMonth() + 1);
    const [bdYear, setBdYear] = useState(now.getFullYear());
    const [bdData, setBdData] = useState<BirthdayClient[] | null>(null);
    const [bdLoading, setBdLoading] = useState(false);
    const [sendingCouponFor, setSendingCouponFor] = useState<string | null>(null);

    const loadBdStatus = async (m = bdMonth, y = bdYear) => {
        setBdLoading(true);
        try {
            const res = await apiFetch<{ clients: BirthdayClient[] }>(`/api/customer-club/birthday-status?month=${m}&year=${y}`);
            setBdData(res.clients);
        } catch { setBdData([]); } finally { setBdLoading(false); }
    };

    useEffect(() => { if (tab === "club") loadBdStatus(); }, [tab]); // eslint-disable-line

    const loadClients = async () => {
        try {
            setErr(null);
            setLoading(true);
            const [data, counts] = await Promise.all([
                apiFetch<Client[]>("/api/clients?limit=500", { method: "GET" }),
                apiFetch<{ total: number; club_members: number }>("/api/clients/counts"),
            ]);
            setItems(data);
            setTrueCounts(counts);
        } catch (e: unknown) {
            setErr((e as Error)?.message || tx("שגיאה בטעינת לקוחות"));
        } finally {
            setLoading(false);
        }
    };

    const loadClubData = async () => {
        // Deliberately no "if (clubStats) return" cache guard here — this tab's
        // data changes whenever anyone joins/leaves the club elsewhere in the
        // app (e.g. the client detail page), so a stale first-load cache meant
        // a newly-joined member could pass every other "is a member" check
        // (badge on the client list, count in the header) yet never appear in
        // this specific tab until a hard page reload.
        setClubLoading(true);
        try {
            const [cs, ls, lb] = await Promise.all([
                apiFetch<ClubStats>("/api/clients/club/stats"),
                apiFetch<LoyaltyStats>("/api/dashboard/loyalty-stats"),
                apiFetch<Leaderboard>("/api/clients/club/leaderboard"),
            ]);
            setClubStats(cs);
            setLoyaltyStats(ls);
            setLeaderboard(lb);
        } catch { /* silent */ } finally {
            setClubLoading(false);
        }
    };

    useEffect(() => { loadClients(); }, []);
    useEffect(() => { if (tab === "club") loadClubData(); }, [tab]);

    const handleDeleteClient = async () => {
        if (!deletingClientId) return;
        try {
            await apiFetch(`/api/clients/${deletingClientId}`, { method: "DELETE" });
            setDeletingClientId(null);
            loadClients();
        } catch (e: unknown) {
            toast.error((e as Error)?.message || tx("שגיאה במחיקת לקוח"));
        }
    };

    const visible = useMemo(() => items
        .filter(c => filter === "regular" ? !c.is_club_member : filter === "club" ? c.is_club_member : true)
        .filter(c => birthdayMonth === "all" ? true : c.birth_date ? new Date(c.birth_date).getMonth() + 1 === birthdayMonth : false)
        .filter(c => !search.trim() ? true : [c.full_name, c.phone, c.email].some(v => v?.toLowerCase().includes(search.toLowerCase())))
    , [items, filter, birthdayMonth, search]);

    const clubCount = items.filter(c => c.is_club_member).length;

    const toggleMemberSort = (key: MemberSortKey) =>
        setMemberSort(s => s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: FIRST_DIR[key] });

    const filteredMembers = useMemo(() => {
        const q = clubSearch.toLowerCase();
        const list = (clubStats?.members || []).filter(m =>
            (!q || m.full_name.toLowerCase().includes(q) || (m.phone || "").includes(q)) &&
            (sourceFilter === "all" || m.source === sourceFilter));
        if (!memberSort) return list;
        const { key, dir } = memberSort;
        const sign = dir === "asc" ? 1 : -1;
        const value = (m: ClubMember): number | null =>
            key === "points" ? m.points
            : key === "joined" ? (m.joined_at ? Date.parse(m.joined_at) : null)
            : daysToBirthday(m.birth_date);
        return [...list].sort((a, b) => {
            if (key === "name") return sign * a.full_name.localeCompare(b.full_name, "he");
            const va = value(a), vb = value(b);
            if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;   // no date — always last
            return sign * (va - vb);
        });
    }, [clubStats, clubSearch, sourceFilter, memberSort]);

    const sortTh = (key: MemberSortKey, label: string, className: string) => {
        const active = memberSort?.key === key;
        return (
            <th className={className} aria-sort={active ? (memberSort!.dir === "asc" ? "ascending" : "descending") : "none"}>
                <button type="button" onClick={() => toggleMemberSort(key)}
                    className={`inline-flex items-center gap-1 font-semibold text-xs hover:text-warning transition-colors ${active ? "text-warning" : "text-ink-muted"}`}>
                    {label}
                    {(() => { const SortIcon = active ? (memberSort!.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown; return <SortIcon className={`h-3.5 w-3.5 ${active ? "text-warning" : "text-ink-subtle"}`} aria-hidden />; })()}
                </button>
            </th>
        );
    };

    return (
        <RequireAuth>
            <AppShell title={tx("לקוחות")}>
                <div className="space-y-5 animate-page-in">

                    <ClientsTabs clubCount={trueCounts?.club_members ?? clubCount} />

                    {/* Header */}
                    <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                            <h2 className="text-xl font-bold text-ink truncate">{tx("רשימת לקוחות")}</h2>
                            {!loading && (
                                <p className="text-sm text-ink-subtle mt-0.5 truncate">
                                    {trueCounts?.total ?? items.length}{tx(" לקוחות סה״כ · ")}{trueCounts?.club_members ?? clubCount} {tx("חברי מועדון")}
                                </p>
                            )}
                        </div>
                        <button data-tour="client-new" onClick={() => setIsModalOpen(true)}
                            className="flex items-center gap-2 bg-brand hover:bg-brand-hover text-on-brand px-4 py-2.5 rounded-control text-sm font-semibold transition-colors shadow-raised shrink-0">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                            {tx("לקוח חדש")}
                        </button>
                    </div>

                    {err && <div className="text-sm text-danger bg-danger-soft border border-danger/25 rounded-control p-3">{err}</div>}

                    {/* ── TAB: כל הלקוחות ── */}
                    {tab === "all" && (
                        <>
                            {!loading && !err && (
                                <div className="space-y-3">
                                    <div className="relative">
                                        <svg className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
                                        </svg>
                                        <input type="text" value={search} onChange={e => setSearch(e.target.value)}
                                            placeholder={tx("חיפוש לפי שם, טלפון או אימייל...")}
                                            className="w-full bg-white border border-line rounded-control ps-9 pe-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ink/10 transition" />
                                        {search && <button onClick={() => setSearch("")} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink-muted">✕</button>}
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {([
                                            { key: "all", label: tx("כולם"), count: trueCounts?.total ?? items.length },
                                            { key: "club", label: tx("מועדון"), count: trueCounts?.club_members ?? clubCount },
                                            { key: "regular", label: tx("רגילים"), count: (trueCounts?.total ?? items.length) - (trueCounts?.club_members ?? clubCount) },
                                        ] as const).map(f => (
                                            <button key={f.key} onClick={() => setFilter(f.key)}
                                                className={`px-3.5 py-1.5 rounded-full text-sm font-semibold transition-all border ${filter === f.key ? "bg-ink text-white border-ink shadow-raised" : "bg-white text-ink-muted border-line hover:border-line-strong"}`}>
                                                {f.label} <span className={`ms-1.5 text-xs ${filter === f.key ? "text-white/70" : "text-ink-subtle"}`}>{f.count}</span>
                                            </button>
                                        ))}
                                        <select value={birthdayMonth} onChange={e => setBirthdayMonth(e.target.value === "all" ? "all" : parseInt(e.target.value))}
                                            className="px-3 py-1.5 rounded-full text-sm font-semibold bg-white border border-line outline-none hover:border-line-strong transition cursor-pointer text-ink-muted">
                                            <option value="all">{tx("כל החודשים")}</option>
                                            {MONTHS.map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
                                        </select>
                                    </div>
                                </div>
                            )}

                            {loading ? (
                                <div className="space-y-2">
                                    {[1,2,3,4,5].map(i => (
                                        <div key={i} className="bg-white rounded-control border border-line p-4 animate-pulse flex items-center gap-3">
                                            <div className="w-10 h-10 bg-surface-muted rounded-full shrink-0" />
                                            <div className="flex-1 space-y-2"><div className="h-3 bg-surface-muted rounded w-1/3" /><div className="h-3 bg-surface-muted rounded w-1/4" /></div>
                                        </div>
                                    ))}
                                </div>
                            ) : !err && (
                                <>
                                    <div className="hidden md:block bg-white rounded-card border border-line shadow-raised overflow-hidden">
                                        <table className="w-full text-sm">
                                            <thead>
                                                <tr className="bg-surface-muted border-b border-line text-ink-muted text-xs font-semibold uppercase tracking-wide">
                                                    <th className="text-start px-5 py-3">{tx("לקוח")}</th>
                                                    <th className="text-start px-5 py-3">{tx("טלפון")}</th>
                                                    <th className="text-start px-5 py-3">{tx("אימייל")}</th>
                                                    <th className="text-start px-5 py-3">{tx("הצטרפות")}</th>
                                                    <th className="px-5 py-3 w-14" />
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-line">
                                                {visible.length === 0 ? (
                                                    <tr><td colSpan={5} className="py-16 text-center">
                                                        <Search className="mx-auto mb-2 h-8 w-8 text-ink-subtle" aria-hidden />
                                                        <div className="text-ink-muted font-medium">{tx("לא נמצאו לקוחות")}</div>
                                                    </td></tr>
                                                ) : visible.map(c => (
                                                    <tr key={c.id} className="hover:bg-surface-muted/80 transition-colors group">
                                                        <td className="px-5 py-3.5">
                                                            <Link href={`/clients/${c.id}`} className="flex items-center gap-3">
                                                                <div className="w-9 h-9 rounded-full bg-surface-muted flex items-center justify-center text-sm font-bold text-ink-muted shrink-0 group-hover:bg-ink group-hover:text-white transition-colors">
                                                                    {(c.full_name || "?")[0].toUpperCase()}
                                                                </div>
                                                                <div>
                                                                    <div className="font-semibold text-ink group-hover:text-ink flex items-center gap-1.5">
                                                                        <span>{c.full_name || c.id.slice(0, 8)}</span>
                                                                        {c.receives_marketing === false && <span title={tx("לא מקבל/ת הודעות שיווקיות")} role="img" aria-label={tx("לא מקבל/ת הודעות שיווקיות")}><BellOff className="h-3.5 w-3.5 text-ink-subtle" aria-hidden /></span>}
                                                                    </div>
                                                                    {c.is_club_member && <span className="text-[10px] bg-warning-soft text-warning font-bold px-1.5 py-0.5 rounded-full">{tx("מועדון")}</span>}
                                                                </div>
                                                            </Link>
                                                        </td>
                                                        <td className="px-5 py-3.5 text-ink-muted text-xs font-mono" dir="ltr">{c.phone || <span className="text-ink-subtle">—</span>}</td>
                                                        <td className="px-5 py-3.5 text-ink-muted text-xs" dir="ltr">{c.email || <span className="text-ink-subtle">—</span>}</td>
                                                        <td className="px-5 py-3.5 text-ink-subtle text-xs">{c.created_at ? new Date(c.created_at).toLocaleDateString(intl()) : "—"}</td>
                                                        <td className="px-5 py-3.5">
                                                            <button onClick={() => setDeletingClientId(c.id)}
                                                                className="opacity-0 group-hover:opacity-100 text-ink-subtle hover:text-danger transition-all p-1.5 rounded-control hover:bg-danger-soft">
                                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                                </svg>
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="md:hidden space-y-2">
                                        {visible.map(c => (
                                            <Link key={c.id} href={`/clients/${c.id}`}
                                                className="flex items-center gap-3 bg-white rounded-control border border-line px-4 py-3.5 active:scale-[0.98] transition-transform">
                                                <div className="w-11 h-11 rounded-full bg-surface-muted flex items-center justify-center text-base font-bold text-ink-muted shrink-0">
                                                    {(c.full_name || "?")[0].toUpperCase()}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="font-semibold text-ink truncate flex items-center gap-2">
                                                        {c.full_name || c.id.slice(0, 8)}
                                                        {c.receives_marketing === false && <span title={tx("לא מקבל/ת הודעות שיווקיות")} role="img" aria-label={tx("לא מקבל/ת הודעות שיווקיות")}><BellOff className="h-3.5 w-3.5 text-ink-subtle" aria-hidden /></span>}
                                                        {c.is_club_member && <span className="inline-flex items-center bg-warning-soft text-warning px-1.5 py-0.5 rounded-full" role="img" aria-label={tx("מועדון")}><Crown className="h-3 w-3" aria-hidden /></span>}
                                                    </div>
                                                    <div className="text-xs text-ink-subtle mt-0.5 font-mono" dir="ltr">{c.phone || tx("אין טלפון")}</div>
                                                </div>
                                            </Link>
                                        ))}
                                    </div>
                                </>
                            )}
                        </>
                    )}

                    {/* ── TAB: מועדון לקוחות ── */}
                    {tab === "club" && (<PlanLock module="customer_club" feature={tx("מועדון לקוחות")}>{
                        clubLoading ? (
                            <div className="flex justify-center items-center h-48">
                                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-warning" />
                            </div>
                        ) : (
                            <div className="space-y-6">
                                {/* Lucky Club — raffles among the club's clients, where the business has it (2026-11-04) */}
                                <LuckyClubCard />
                                {/* Stats cards */}
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                    {[
                                        { label: tx("סה״כ חברי מועדון"), value: clubStats?.total ?? 0, icon: Crown, bg: "bg-warning-soft", fg: "text-warning" },
                                        { label: tx("הצטרפו החודש"), value: clubStats?.this_month ?? 0, icon: Sparkles, bg: "bg-brand-soft", fg: "text-brand-text" },
                                        { label: tx("דרך קישור"), value: clubStats?.via_landing ?? 0, icon: Link2, bg: "bg-success-soft", fg: "text-success" },
                                        { label: tx("הכנסה ידנית"), value: clubStats?.via_manual ?? 0, icon: PenLine, bg: "bg-info-soft", fg: "text-info" },
                                    ].map(s => (
                                        <div key={s.label} className={`${s.bg} rounded-card border border-line shadow-raised p-3 flex items-center gap-3 min-w-0`}>
                                            <div className="w-10 h-10 rounded-control bg-surface flex items-center justify-center shadow-raised shrink-0"><s.icon className={`h-5 w-5 ${s.fg}`} aria-hidden /></div>
                                            <div className="min-w-0">
                                                <div className="text-xl font-black text-ink">{s.value}</div>
                                                <div className="text-xs text-ink-muted mt-0.5 truncate">{s.label}</div>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {/* Points summary */}
                                {loyaltyStats && (
                                    <div className="bg-white rounded-card border border-line shadow-raised p-6">
                                        <h3 className="font-bold text-ink mb-4">{tx("סיכום נקודות נאמנות")}</h3>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                            <div className="bg-surface-muted rounded-control p-4">
                                                <div className="text-xs font-bold text-ink-subtle uppercase tracking-widest mb-1">{tx("נקודות שהוענקו")}</div>
                                                <div className="text-2xl font-black text-ink">{loyaltyStats.total_points_awarded.toLocaleString()}</div>
                                                <div className="text-xs text-ink-subtle mt-0.5">= ₪{loyaltyStats.total_points_awarded.toLocaleString()}</div>
                                            </div>
                                            <div className="bg-success-soft rounded-control p-4">
                                                <div className="text-xs font-bold text-success uppercase tracking-widest mb-1">{tx("נקודות שמומשו")}</div>
                                                <div className="text-2xl font-black text-success">{loyaltyStats.total_points_redeemed.toLocaleString()}</div>
                                                <div className="text-xs text-success mt-0.5">= ₪{loyaltyStats.total_points_redeemed_ils.toLocaleString()}{tx(" הנחות")}</div>
                                            </div>
                                            <div className="bg-warning-soft rounded-control p-4">
                                                <div className="text-xs font-bold text-warning uppercase tracking-widest mb-1">{tx("יתרה אצל לקוחות")}</div>
                                                <div className="text-2xl font-black text-warning">{loyaltyStats.total_outstanding_points.toLocaleString()}</div>
                                                <div className="text-xs text-warning mt-0.5">= ₪{loyaltyStats.total_outstanding_ils.toLocaleString()}{tx(" פוטנציאל")}</div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Leaderboard */}
                                {leaderboard && (
                                    <div className="bg-white rounded-card border border-line shadow-raised overflow-hidden">
                                        <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
                                            <h3 className="font-bold text-ink shrink-0">{tx("לוח אלופים")}</h3>
                                            <div className="flex gap-2 flex-wrap">
                                                {([["payers",tx("שילמו הכי הרבה")],["visitors",tx("ביקרו הכי הרבה")]] as const).map(([key,label]) => (
                                                    <button key={key} type="button" onClick={() => setLeaderTab(key)}
                                                        className={`px-3 py-1.5 rounded-control text-xs font-bold transition-all shrink-0 ${leaderTab===key ? "bg-ink text-white" : "bg-surface-muted text-ink-muted hover:bg-line"}`}>
                                                        {label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="divide-y divide-line">
                                            {(leaderTab==="payers" ? leaderboard.top_payers : leaderboard.top_visitors).map((e, i) => (
                                                <Link key={e.id} href={`/clients/${e.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-muted transition-colors">
                                                    <div className="text-xl w-7 flex justify-center shrink-0">
                                                        {i < 3 ? <Medal className={`h-5 w-5 ${i === 0 ? "text-warning" : i === 1 ? "text-ink-subtle" : "text-warning/60"}`} aria-label={`#${i + 1}`} /> : <span className="text-xs text-ink-subtle font-bold">#{i+1}</span>}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="font-bold text-ink text-sm truncate">{e.full_name}</span>
                                                            {e.is_club_member && <span className="text-[9px] bg-warning-soft text-warning px-1.5 py-0.5 rounded-full font-bold shrink-0 inline-flex items-center gap-0.5"><Crown className="h-2.5 w-2.5" aria-hidden />VIP</span>}
                                                        </div>
                                                        {e.phone && <div className="text-xs text-ink-subtle" dir="ltr">{e.phone}</div>}
                                                    </div>
                                                    <div className="text-start shrink-0">
                                                        {leaderTab==="payers"
                                                            ? <div className="text-sm font-black text-success" dir="ltr">₪{((e.total_paid_cents??0)/100).toLocaleString()}</div>
                                                            : <div className="text-sm font-black text-brand-text">{e.visit_count}{tx(" ביקורים")}</div>}
                                                        <div className="text-[10px] text-warning inline-flex items-center gap-0.5"><Star className="h-2.5 w-2.5" aria-hidden />{e.loyalty_points}</div>
                                                    </div>
                                                </Link>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Member list */}
                                <div className="bg-white rounded-card border border-line shadow-raised overflow-x-auto">
                                    <div className="p-4 border-b border-line flex flex-col sm:flex-row gap-3">
                                        <input type="text" placeholder={tx("חיפוש לפי שם או טלפון...")} value={clubSearch}
                                            onChange={e => setClubSearch(e.target.value)}
                                            className="flex-1 rounded-control border border-line px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-warning" />
                                        <div className="flex gap-2">
                                            {(["all", "landing", "manual"] as const).map(f => (
                                                <button key={f} onClick={() => setSourceFilter(f)}
                                                    className={`px-4 py-2 rounded-control text-sm font-medium transition-colors border ${sourceFilter === f ? "bg-warning text-white border-warning" : "bg-white text-ink-muted border-line hover:bg-warning-soft"}`}>
                                                    {f === "all" ? tx("הכל") : f === "landing" ? tx("קישור") : tx("ידני")}
                                                </button>
                                            ))}
                                        </div>
                                        {/* on a narrow screen some columns are hidden — sorting by them is chosen here */}
                                        <select title={tx("מיון")} aria-label={tx("מיון")}
                                            value={memberSort ? `${memberSort.key}:${memberSort.dir}` : ""}
                                            onChange={e => {
                                                const [key, dir] = e.target.value.split(":") as [MemberSortKey, "asc" | "desc"];
                                                setMemberSort(e.target.value ? { key, dir } : null);
                                            }}
                                            className="lg:hidden rounded-control border border-line bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-warning">
                                            {MEMBER_SORTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                        </select>
                                    </div>
                                    {filteredMembers.length === 0 ? (
                                        <div className="py-16 text-center space-y-2">
                                            <Crown className="mx-auto h-12 w-12 text-warning" aria-hidden />
                                            <div className="text-ink-muted font-semibold">{tx("אין חברי מועדון")}</div>
                                        </div>
                                    ) : (
                                        <table className="w-full min-w-105 text-sm">
                                            <thead>
                                                <tr className="bg-surface-muted border-b border-line">
                                                    {sortTh("name", tx("שם"), "text-start px-5 py-3")}
                                                    <th className="text-start px-5 py-3 font-semibold text-ink-muted text-xs hidden sm:table-cell">{tx("טלפון")}</th>
                                                    {sortTh("points", tx("נקודות"), "text-start px-5 py-3")}
                                                    {sortTh("birthday", tx("יום הולדת"), "text-start px-5 py-3 hidden md:table-cell")}
                                                    {sortTh("joined", tx("הצטרפות"), "text-start px-5 py-3 hidden lg:table-cell")}
                                                    <th className="text-start px-5 py-3 font-semibold text-ink-muted text-xs">{tx("מקור")}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-line">
                                                {filteredMembers.map(m => {
                                                    const today = new Date();
                                                    const isBirthdayThisMonth = m.birth_date
                                                        ? new Date(m.birth_date).getMonth() === today.getMonth()
                                                        : false;
                                                    const isBirthdayToday = m.birth_date
                                                        ? new Date(m.birth_date).getDate() === today.getDate() && isBirthdayThisMonth
                                                        : false;
                                                    return (
                                                    <tr key={m.id} className={`hover:bg-surface-muted transition-colors ${isBirthdayToday ? "bg-brand-soft" : ""}`}>
                                                        <td className="px-5 py-3.5 max-w-40">
                                                            <Link href={`/clients/${m.id}`} className="flex items-center gap-2.5 min-w-0">
                                                                <div className="w-8 h-8 rounded-full bg-warning-soft text-warning flex items-center justify-center text-xs font-bold shrink-0">
                                                                    {m.full_name[0] || "?"}
                                                                </div>
                                                                <span className="font-medium text-ink hover:text-warning truncate">{m.full_name}</span>
                                                                {isBirthdayToday && <Cake className="h-4 w-4 shrink-0 text-brand-text" aria-label={tx("יום הולדת היום")} />}
                                                            </Link>
                                                        </td>
                                                        <td className="px-5 py-3.5 text-ink-muted hidden sm:table-cell" dir="ltr">{m.phone || "—"}</td>
                                                        <td className="px-5 py-3.5">
                                                            {m.points > 0 ? (
                                                                <span className="inline-flex items-center gap-1 bg-warning-soft text-warning font-semibold px-2.5 py-0.5 rounded-full text-xs"><Star className="h-3 w-3" aria-hidden />{m.points}</span>
                                                            ) : <span className="text-ink-subtle text-xs">0</span>}
                                                        </td>
                                                        <td className="px-5 py-3.5 hidden md:table-cell">
                                                            {m.birth_date ? (
                                                                <span className={`text-xs font-medium ${isBirthdayThisMonth ? "text-brand-text font-bold" : "text-ink-muted"}`}>
                                                                    {isBirthdayThisMonth && <PartyPopper className="inline h-3.5 w-3.5 me-1 align-[-2px]" aria-hidden />}
                                                                    {new Date(m.birth_date).toLocaleDateString(intl(), { day: "2-digit", month: "2-digit" })}
                                                                </span>
                                                            ) : <span className="text-ink-subtle text-xs">—</span>}
                                                        </td>
                                                        <td className="px-5 py-3.5 text-ink-muted text-xs hidden lg:table-cell">
                                                            {m.joined_at ? new Date(m.joined_at).toLocaleDateString(intl()) : "—"}
                                                        </td>
                                                        <td className="px-5 py-3.5">
                                                            {m.source === "landing"
                                                                ? <span className="inline-flex items-center gap-1 bg-success-soft text-success font-medium px-2.5 py-0.5 rounded-full text-xs border border-success/25">{tx("קישור")}</span>
                                                                : <span className="inline-flex items-center gap-1 bg-brand-soft text-brand-text font-medium px-2.5 py-0.5 rounded-full text-xs border border-brand/25">{tx("ידני")}</span>}
                                                        </td>
                                                    </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    )}
                                </div>

                                {/* ── Birthday Coupon Status ── */}
                                <div className="bg-white rounded-card border border-line shadow-raised overflow-x-auto">
                                    <div className="p-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div>
                                            <h3 className="font-bold text-ink">{tx("קופוני יום הולדת — מי קיבל ומי לא")}</h3>
                                            <p className="text-xs text-ink-subtle mt-0.5">{tx("כל הלקוחות עם יום הולדת בחודש הנבחר, סטטוס שליחה ומימוש")}</p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <select title={tx("בחר חודש")} value={bdMonth} onChange={e => { const m = Number(e.target.value); setBdMonth(m); loadBdStatus(m, bdYear); }}
                                                className="text-sm border border-line rounded-control px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-brand/25">
                                                {MONTHS.map((name, i) => <option key={i} value={i + 1}>{name}</option>)}
                                            </select>
                                            <select title={tx("בחר שנה")} value={bdYear} onChange={e => { const y = Number(e.target.value); setBdYear(y); loadBdStatus(bdMonth, y); }}
                                                className="text-sm border border-line rounded-control px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-brand/25">
                                                {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map(y => <option key={y} value={y}>{y}</option>)}
                                            </select>
                                            <button type="button" onClick={() => loadBdStatus(bdMonth, bdYear)}
                                                className="px-3 py-1.5 bg-brand text-on-brand text-sm font-semibold rounded-control hover:bg-brand-hover transition" aria-label={tx("רענון")}>
                                                <RefreshCw className="h-4 w-4" aria-hidden />
                                            </button>
                                        </div>
                                    </div>

                                    {bdLoading ? (
                                        <div className="flex justify-center py-10">
                                            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-brand-text" />
                                        </div>
                                    ) : !bdData || bdData.length === 0 ? (
                                        <div className="py-10 text-center text-ink-subtle text-sm">
                                            <Cake className="mx-auto mb-2 h-8 w-8 text-ink-subtle" aria-hidden />
                                            {tx("אין לקוחות עם יום הולדת ב")}{MONTHS[bdMonth - 1]}
                                        </div>
                                    ) : (
                                        <table className="w-full min-w-150 text-sm">
                                            <thead>
                                                <tr className="bg-surface-muted border-b border-line text-xs text-ink-muted font-semibold">
                                                    <th className="text-start px-4 py-3">{tx("שם")}</th>
                                                    <th className="text-start px-4 py-3 hidden sm:table-cell">{tx("תאריך")}</th>
                                                    <th className="text-start px-4 py-3">{tx("מועדון")}</th>
                                                    <th className="text-start px-4 py-3">{tx("קוד קופון")}</th>
                                                    <th className="text-start px-4 py-3">{tx("נשלח")}</th>
                                                    <th className="text-start px-4 py-3">{tx("סטטוס")}</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {bdData.map(c => {
                                                    const today = new Date();
                                                    today.setHours(0, 0, 0, 0);
                                                    // the server says when this client's message goes out (the studio's choice:
                                                    // the 1st of the birthday month, or 2 days before); the daily run is at 10:00
                                                    const localDay = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
                                                    const sendDate = localDay(c.send_from);
                                                    const sendUntil = localDay(c.send_until);
                                                    const beforeRun = new Date().getHours() < 10;
                                                    const canSendNow = c.is_club_member && !c.message_sent && c.may_receive_marketing && c.coupon_status !== "redeemed";
                                                    const statusConfig: Record<string, { label: string; cls: string }> = {
                                                        active:   { label: tx("פעיל"),    cls: "bg-success-soft text-success border-success/25" },
                                                        redeemed: { label: tx("מומש"),  cls: "bg-brand-soft text-brand-text border-brand/25" },
                                                        expired:  { label: tx("פג תוקף"), cls: "bg-surface-muted text-ink-muted border-line" },
                                                        not_sent: { label: tx("לא נשלח"), cls: "bg-surface-muted text-ink-subtle border-line" },
                                                        pending:  c.message_sent
                                                            ? { label: tx("נשלח"), cls: "bg-success-soft text-success border-success/25" }
                                                            : !c.may_receive_marketing
                                                            ? { label: tx("לא יישלח — לא מאשר/ת שיווק"), cls: "bg-surface-muted text-ink-muted border-line" }
                                                            : sendUntil < today || (sendUntil.getTime() === today.getTime() && !beforeRun)
                                                            ? { label: tx("לא קיבל"), cls: "bg-danger-soft text-danger border-danger/25" }
                                                            : sendDate <= today
                                                            ? { label: beforeRun ? tx("יישלח היום ב-10:00") : tx("יישלח מחר ב-10:00"), cls: "bg-warning-soft text-warning border-warning/25" }
                                                            : { label: tx("יישלח ב-{0}", { 0: sendDate.toLocaleDateString(intl(), { day: "2-digit", month: "2-digit" }) }), cls: "bg-surface-muted text-ink-muted border-line" },
                                                    };
                                                    const st = statusConfig[c.coupon_status] ?? { label: c.coupon_status, cls: "bg-surface-muted text-ink-subtle border-line" };
                                                    return (
                                                        <tr key={c.client_id} className="border-b border-line hover:bg-surface-muted/50 transition-colors">
                                                            <td className="px-4 py-3 font-medium text-ink">
                                                                {c.full_name}
                                                                {!c.is_club_member && <span className="ms-1 text-xs text-ink-subtle">{tx("(לא חבר)")}</span>}
                                                                {!c.may_receive_marketing && <span className="ms-1 text-xs text-danger" title={tx("לא מקבל/ת הודעות שיווקיות")} role="img" aria-label={tx("לא מקבל/ת הודעות שיווקיות")}><Ban className="inline h-3.5 w-3.5 align-[-2px]" aria-hidden /></span>}
                                                                {c.redeemed_at && (
                                                                    <div className="text-xs text-brand-text mt-0.5">
                                                                        {tx("מומש:")} {new Date(c.redeemed_at).toLocaleDateString(intl())}
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="px-4 py-3 text-ink-muted hidden sm:table-cell">
                                                                {c.birth_date ? new Date(c.birth_date).toLocaleDateString(intl(), { day: "2-digit", month: "2-digit" }) : "—"}
                                                            </td>
                                                            <td className="px-4 py-3">
                                                                {c.is_club_member
                                                                    ? <span className="text-xs font-bold text-warning">{tx("כן")}</span>
                                                                    : <span className="text-xs text-ink-subtle">{tx("לא")}</span>}
                                                            </td>
                                                            <td className="px-4 py-3">
                                                                {c.coupon_code
                                                                    ? <span className="font-mono font-bold text-ink bg-surface-muted px-2 py-0.5 rounded text-xs">{c.coupon_code}</span>
                                                                    : <span className="text-ink-subtle text-xs">—</span>}
                                                                {c.coupon_discount && <span className="text-xs text-ink-subtle ms-1">({c.coupon_discount}%)</span>}
                                                            </td>
                                                            <td className="px-4 py-3">
                                                                {c.message_sent
                                                                    ? <span className="text-xs text-success font-semibold">{tx("נשלח")}</span>
                                                                    : <span className="text-xs text-ink-subtle">{tx("לא")}</span>}
                                                            </td>
                                                            <td className="px-4 py-3">
                                                                <div className="flex items-center gap-2">
                                                                    <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${st.cls}`}>
                                                                        {st.label}
                                                                    </span>
                                                                    {canSendNow && (
                                                                        <button
                                                                            type="button"
                                                                            disabled={sendingCouponFor === c.client_id}
                                                                            onClick={async () => {
                                                                                setSendingCouponFor(c.client_id);
                                                                                try {
                                                                                    await apiFetch(`/api/customer-club/send-birthday-coupon/${c.client_id}?month=${bdMonth}&year=${bdYear}`, { method: "POST" });
                                                                                    toast.success(tx("קופון נשלח ל{0}", { 0: c.full_name }));
                                                                                    loadBdStatus(bdMonth, bdYear);
                                                                                } catch (e: unknown) {
                                                                                    toast.error((e as Error)?.message || tx("שגיאה בשליחה"));
                                                                                } finally {
                                                                                    setSendingCouponFor(null);
                                                                                }
                                                                            }}
                                                                            className="text-xs font-semibold px-2 py-0.5 rounded-full border bg-brand-soft text-brand-text border-brand/25 hover:bg-brand-soft-strong transition-colors disabled:opacity-50 disabled:cursor-wait whitespace-nowrap"
                                                                        >
                                                                            {sendingCouponFor === c.client_id ? tx("שולח...") : tx("שלח עכשיו")}
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    )}

                                    {/* Summary row */}
                                    {bdData && bdData.length > 0 && (
                                        <div className="px-4 py-3 bg-surface-muted border-t border-line flex gap-4 text-xs text-ink-muted flex-wrap">
                                            <span>{tx("סה״כ: ")}<strong className="text-ink">{bdData.length}</strong></span>
                                            <span>{tx("חברי מועדון: ")}<strong className="text-warning">{bdData.filter(c => c.is_club_member).length}</strong></span>
                                            <span>{tx("נשלח: ")}<strong className="text-success">{bdData.filter(c => c.message_sent).length}</strong></span>
                                            <span>{tx("מומש: ")}<strong className="text-brand-text">{bdData.filter(c => c.coupon_status === "redeemed").length}</strong></span>
                                            <span>{tx("לא מקבל (לא חבר / לא מאשר שיווק): ")}<strong className="text-danger">{bdData.filter(c => !c.is_club_member || !c.may_receive_marketing).length}</strong></span>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )
                    }</PlanLock>)}
                </div>

                {/* Delete modal */}
                {deletingClientId && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4">
                        <div className="bg-white rounded-dialog w-full max-w-sm shadow-overlay p-6 text-center">
                            <div className="w-14 h-14 bg-danger-soft text-danger rounded-card flex items-center justify-center mx-auto mb-4">
                                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                            </div>
                            <h3 className="text-lg font-bold text-ink mb-1">{tx("מחיקת לקוח")}</h3>
                            <p className="text-sm text-ink-muted mb-6">{tx("הלקוח יוסתר מהמערכת.")}</p>
                            <div className="flex gap-3">
                                <button onClick={() => setDeletingClientId(null)} className="flex-1 py-2.5 text-sm font-semibold text-ink bg-surface-muted hover:bg-line rounded-control transition">{tx("ביטול")}</button>
                                <button onClick={handleDeleteClient} className="flex-1 py-2.5 text-sm font-semibold text-white bg-danger hover:bg-danger/90 rounded-control transition">{tx("מחק")}</button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Add client modal */}
                {isModalOpen && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4">
                        <div data-tour="client-form" className="bg-white rounded-card w-full max-w-sm shadow-overlay overflow-hidden">
                            <div className="px-5 py-4 border-b border-line flex items-center justify-between">
                                <h3 className="text-base font-bold text-ink">{tx("לקוח חדש")}</h3>
                                <button onClick={() => setIsModalOpen(false)} className="text-ink-subtle hover:text-ink-muted w-8 h-8 flex items-center justify-center rounded-control hover:bg-line/70 transition">✕</button>
                            </div>
                            <div className="p-5 max-h-[80dvh] overflow-y-auto">
                                {/* one form for every place a client is added (components/NewClientForm) */}
                                <NewClientForm phoneRequired onCancel={() => setIsModalOpen(false)}
                                    onCreated={() => { setIsModalOpen(false); loadClients(); }} />
                            </div>
                        </div>
                    </div>
                )}
            </AppShell>
        </RequireAuth>
    );
}

export default function Page() {
    return (
        <Suspense fallback={null}>
            <PageInner />
        </Suspense>
    );
}
