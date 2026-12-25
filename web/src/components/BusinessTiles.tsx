"use client";

// "ניהול עסק" on the phone — the categories (lib/businessSections), each opening its screens as small buttons, and a
// search over every screen (the owner, 2026-10-15: "a clean menu, eight tiles, each opens its screens"). A category with
// one screen opens it straight. What shows follows the plan and, for a manager, what the owner allowed. The bar's sheet
// (BottomNav) and the /business page on a phone both show it.
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronRight, Lock, LogOut, Search, X, type LucideIcon } from "lucide-react";
import { clearToken } from "@/lib/api";
import { useBusinessSections, type BusinessItem } from "@/lib/businessSections";
import { useLang } from "@/components/LanguageProvider";
import { ICON_STROKE } from "@/lib/design";

function Tile({ item, locked = false, onNavigate }: {
    item: BusinessItem; locked?: boolean; onNavigate?: () => void;
}) {
    const pathname = usePathname();
    const { tr } = useLang();
    const path = item.href.split("?")[0];
    const active = pathname === path || pathname?.startsWith(path + "/");
    return (
        <Link href={item.href} onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`relative flex flex-col items-center gap-1.5 py-3 px-1 rounded-card text-center transition-colors focus-visible:outline-2 focus-visible:outline-brand-text ${
                active ? "bg-brand-soft text-brand-text ring-1 ring-brand/25" : "bg-surface-muted text-ink hover:bg-brand-soft"}`}>
            <item.icon className="w-6 h-6" strokeWidth={ICON_STROKE} aria-hidden />
            <span className="text-caption font-semibold leading-tight">{item.label}</span>
            {locked && <Lock className="absolute top-1.5 end-1.5 w-3 h-3 text-ink-subtle" aria-label={tr("לא במסלול")} />}
        </Link>
    );
}

function CategoryTile({ label, icon: Icon, count, onOpen }: {
    label: string; icon: LucideIcon; count: number; onOpen: () => void;
}) {
    const { tr } = useLang();
    return (
        <button type="button" onClick={onOpen}
            className="relative flex flex-col items-start gap-2 p-3.5 rounded-card bg-surface-muted hover:bg-brand-soft text-start transition-colors focus-visible:outline-2 focus-visible:outline-brand-text">
            <Icon className="w-6 h-6 text-brand-text" strokeWidth={ICON_STROKE} aria-hidden />
            <span className="text-body font-bold text-ink leading-tight">{label}</span>
            <span className="text-caption text-ink-muted">{count === 1 ? tr("מסך אחד") : tr("{n} מסכים", { n: count })}</span>
        </button>
    );
}

export default function BusinessTiles({ active = true, onNavigate }: { active?: boolean; onNavigate?: () => void }) {
    const { groups, plan } = useBusinessSections(active);
    const { tr } = useLang();
    const router = useRouter();
    const [open, setOpen] = useState<string | null>(null);      // the category shown
    const [query, setQuery] = useState("");

    const lockedOf = (item: BusinessItem) => !!item.module && !plan.has(item.module);
    const go = (item: BusinessItem) => { onNavigate?.(); router.push(item.href); };

    const q = query.trim();
    const found = q ? groups.flatMap(g => g.items).filter(i => i.label.includes(q) || i.description.includes(q)) : [];
    const category = open ? groups.find(g => g.groupLabel === open) : undefined;

    return (
        <div className="space-y-4">
            <label className="flex items-center gap-2 bg-surface border border-line rounded-control px-3 h-11 focus-within:border-brand-text">
                <Search className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden />
                <input value={query} onChange={e => { setQuery(e.target.value); setOpen(null); }} placeholder={tr("חיפוש מסך…")}
                    className="flex-1 min-w-0 bg-transparent outline-none text-base" aria-label={tr("חיפוש מסך")} />
                {query && (
                    <button type="button" onClick={() => setQuery("")} aria-label={tr("ניקוי החיפוש")} className="p-1 text-ink-subtle">
                        <X className="w-4 h-4" aria-hidden />
                    </button>
                )}
            </label>

            {q ? (
                found.length ? (
                    <div className="grid grid-cols-3 gap-2.5">
                        {found.map(item => <Tile key={item.href} item={item} locked={lockedOf(item)} onNavigate={onNavigate} />)}
                    </div>
                ) : (
                    <p className="text-center text-small text-ink-muted py-6">{tr("לא נמצא מסך בשם הזה")}</p>
                )
            ) : category ? (
                <div className="space-y-3">
                    <button type="button" onClick={() => setOpen(null)}
                        className="flex items-center gap-1.5 text-small font-bold text-brand-text">
                        <ChevronRight className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" aria-hidden /> {tr("כל הקטגוריות")}
                    </button>
                    <div className="flex items-center gap-2">
                        <category.icon className="w-5 h-5 text-brand-text" strokeWidth={ICON_STROKE} aria-hidden />
                        <span className="text-heading font-extrabold text-ink">{category.groupLabel}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                        {category.items.map(item => <Tile key={item.href} item={item} locked={lockedOf(item)} onNavigate={onNavigate} />)}
                    </div>
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-2.5">
                    {groups.map(g => (
                        <CategoryTile key={g.groupLabel} label={g.groupLabel} icon={g.icon} count={g.items.length}
                            onOpen={() => (g.items.length === 1 ? go(g.items[0]) : setOpen(g.groupLabel))} />
                    ))}
                </div>
            )}

            <button type="button" onClick={() => { clearToken(); router.replace("/login"); }}
                className="w-full flex min-h-11 items-center justify-center gap-2 rounded-control bg-danger-soft text-danger text-small font-semibold transition-colors hover:bg-danger-soft/70">
                <LogOut className="w-5 h-5" aria-hidden /> {tr("התנתקות")}
            </button>
        </div>
    );
}
