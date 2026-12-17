"use client";

// "ניהול עסק" — the categories (lib/businessSections) as categories that open and close, each tool one compact row
// (the owner, 2026-12-17, with a mockup: no big cards; a row is an icon, the name, a short description and an arrow;
// several categories open at once, ~200ms; a search over the names and descriptions). The same tools, links, plan
// and permission rules as before — only the look. The phone's "ניהול עסק" sheet (BottomNav → BusinessTiles) is apart.
import { useId, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Lock, type LucideIcon } from "lucide-react";
import { useBusinessSections, type BusinessItem } from "@/lib/businessSections";
import { fillTerms, useTerms } from "@/lib/useTerms";
import { useLang } from "@/components/LanguageProvider";

import { ICON_STROKE } from "@/lib/design";       // one line weight for every icon on the page
export { ICON_STROKE };
const ACCENT = "text-blue-600";                 // #2563EB — the mockup's blue

type Group = { groupLabel: string; icon: LucideIcon; items: BusinessItem[] };

function Row({ item, lockedIn }: { item: BusinessItem; lockedIn: string | null }) {
    const { tr } = useLang();
    return (
        <li>
            <Link href={item.href}
                className="group flex items-center gap-3 sm:gap-4 min-h-[60px] px-3 sm:px-4 py-2.5 rounded-xl transition-colors duration-200 hover:bg-[var(--background)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40">
                <item.icon className="w-6 h-6 shrink-0 text-[var(--foreground)]" strokeWidth={ICON_STROKE} aria-hidden />
                <span className="min-w-0 flex-1 sm:flex-none sm:w-56 lg:w-72">
                    <span className="flex items-center gap-2">
                        <span className="text-base font-bold text-[var(--foreground)]">{item.label}</span>
                        {lockedIn && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-[var(--foreground-muted)]">
                                <Lock className="w-3 h-3" strokeWidth={ICON_STROKE} aria-hidden />{tr("במסלול {0}", { 0: lockedIn })}
                            </span>
                        )}
                    </span>
                    {/* on the phone the description goes under the name, one line */}
                    <span className="block sm:hidden mt-0.5 truncate text-xs text-[var(--foreground-muted)]">{item.description}</span>
                </span>
                <span className="hidden sm:block flex-1 min-w-0 text-[15px] text-[var(--foreground-muted)]">{item.description}</span>
                <ChevronRight className="w-5 h-5 shrink-0 text-[var(--foreground)] transition-colors group-hover:text-blue-600" strokeWidth={ICON_STROKE} aria-hidden />
            </Link>
        </li>
    );
}

function Category({ group, open, onToggle, lockedIn }: {
    group: Group; open: boolean; onToggle: () => void; lockedIn: (item: BusinessItem) => string | null;
}) {
    const id = useId();
    const summary = group.items.map(i => i.label).join(", ");      // what's inside — said while it's closed
    return (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-[var(--surface)] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <h2 className="m-0">
                <button type="button" id={`${id}-head`} aria-expanded={open} aria-controls={`${id}-panel`} onClick={onToggle}
                    className={`flex w-full items-center gap-3 sm:gap-4 min-h-16 px-4 sm:px-6 py-3 text-start transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600/40 ${
                        open ? "bg-blue-50" : "hover:bg-[var(--background)]"}`}>
                    <group.icon className={`w-7 h-7 shrink-0 ${ACCENT}`} strokeWidth={ICON_STROKE} aria-hidden />
                    <span className="min-w-0 flex-1 sm:flex-none sm:w-56 lg:w-72 text-xl font-bold text-[var(--foreground)]">{group.groupLabel}</span>
                    <span className="hidden sm:block flex-1 min-w-0 truncate text-[15px] text-[var(--foreground-muted)]" title={open ? undefined : summary}>
                        {open ? "" : summary}
                    </span>
                    <ChevronDown className={`w-5 h-5 shrink-0 text-[var(--foreground)] transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
                        strokeWidth={ICON_STROKE} aria-hidden />
                </button>
            </h2>
            {/* opens and closes in ~200ms; closed, its links are out of reach of the keyboard and screen readers */}
            <div id={`${id}-panel`} role="region" aria-labelledby={`${id}-head`} inert={!open}
                className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                <div className="min-h-0 overflow-hidden">
                    <ul className="mx-2 sm:mx-4 py-1 divide-y divide-slate-200">
                        {group.items.map(item => <Row key={item.href} item={item} lockedIn={lockedIn(item)} />)}
                    </ul>
                </div>
            </div>
        </section>
    );
}

/** The tools in their categories; `query` — the search, by a tool's name or description (or its category's name). */
export default function BusinessAccordion({ query = "" }: { query?: string }) {
    const { groups, plan } = useBusinessSections();
    const terms = useTerms();                               // the business's words in the descriptions
    const { tr } = useLang();
    // what the owner opened or closed; untouched — the first category open, the rest closed
    const [toggled, setToggled] = useState<Record<string, boolean>>({});

    const lockedIn = (item: BusinessItem) => (item.module && !plan.has(item.module) ? plan.upgrade(item.module) || "" : null);
    const filled: Group[] = groups.map(g => ({ ...g, items: g.items.map(i => ({ ...i, description: fillTerms(i.description, terms) })) }));

    const q = query.trim().toLowerCase();
    const has = (text: string) => text.toLowerCase().includes(q);
    const shown: Group[] = q
        ? filled.map(g => (has(g.groupLabel) ? g : { ...g, items: g.items.filter(i => has(i.label) || has(i.description)) }))
                .filter(g => g.items.length > 0)
        : filled;

    if (q && shown.length === 0) {
        return (
            <p className="rounded-2xl border border-slate-200 bg-[var(--surface)] px-6 py-10 text-center text-sm text-[var(--foreground-muted)]">
                {tr("לא נמצא כלי בשם הזה")}
            </p>
        );
    }
    return (
        <div className="space-y-4">
            {shown.map((g, index) => {
                const open = q ? true : (toggled[g.groupLabel] ?? index === 0);       // while searching — every match open
                return (
                    <Category key={g.groupLabel} group={g} open={open} lockedIn={lockedIn}
                        onToggle={() => setToggled(t => ({ ...t, [g.groupLabel]: !open }))} />
                );
            })}
        </div>
    );
}
