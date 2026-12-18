"use client";

import { useMemo, useState } from "react";
import { Ban, Check, Search, Wand2 } from "lucide-react";
import BottomSheet from "@/components/ui/bottom-sheet";
import { ICON_STROKE } from "@/lib/design";
import { cn } from "@/lib/utils";
import { tx } from "@/lib/i18n";
import { domainLabel, ICON_INFO, iconGroups, iconLabel } from "@/lib/serviceIcons/icons";
import { ICON_KEYS, iconWords, normalize, type Domain, type IconKey, type IconMode } from "@/lib/serviceIcons/resolve";
import { IconGlyph } from "./ServiceIcon";

// The icon library (the owner's mockup, 2026-12-18): search, the fields as groups (the business's own first), the
// icons in a grid, the one in use marked — and one tap back to the automatic pick, or no icon at all. A sheet from
// the bottom on a phone, a window on a computer (components/ui/bottom-sheet).
export default function IconPicker({ open, onClose, mode, iconKey, autoKey, field, onPick }: {
    open: boolean;
    onClose: () => void;
    /** what the service has now */
    mode: IconMode;
    iconKey: IconKey | null;
    /** the icon the system picks by itself for this service */
    autoKey: IconKey;
    /** the business's field — its icons come first */
    field: Domain | null;
    onPick: (mode: IconMode, key: IconKey | null) => void;
}) {
    const groups = useMemo(() => iconGroups(field), [field]);
    const [group, setGroup] = useState<Domain | "all">("all");
    const [query, setQuery] = useState("");
    const q = normalize(query);
    // the search knows the names and every word that leads to an icon ("ג'ל" finds the polish bottle) — from a word's
    // start, so "גל" isn't found inside "רגליים"
    const found = useMemo(() => q ? ICON_KEYS.filter(k =>
        [ICON_INFO[k].he, ICON_INFO[k].en, ...iconWords(k)].some(w => ` ${normalize(w)}`.includes(` ${q}`))) : [], [q]);
    const shown = q ? [{ domain: null, keys: found }] : group === "all" ? groups : groups.filter(g => g.domain === group);
    const current = mode === "custom" ? iconKey : mode === "auto" ? autoKey : null;

    const pick = (key: IconKey) => { onPick("custom", key); onClose(); };

    return (
        <BottomSheet open={open} onClose={onClose} title={tx("בחירת אייקון")} layer="z-[1100]" className="sm:max-w-2xl"
            footer={
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => { onPick("auto", null); onClose(); }} aria-pressed={mode === "auto"}
                        className={cn("inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3 text-sm font-bold transition",
                            mode === "auto" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50")}>
                        <Wand2 className="size-4" strokeWidth={ICON_STROKE} aria-hidden />
                        {tx("בחירה אוטומטית")}
                        <span className="hidden size-7 place-items-center rounded-lg bg-white text-blue-600 ring-1 ring-slate-200 sm:grid"><IconGlyph iconKey={autoKey} className="size-4" /></span>
                    </button>
                    <button type="button" onClick={() => { onPick("none", null); onClose(); }} aria-pressed={mode === "none"}
                        className={cn("inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3 text-sm font-bold transition",
                            mode === "none" ? "border-slate-400 bg-slate-100 text-slate-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50")}>
                        <Ban className="size-4" strokeWidth={ICON_STROKE} aria-hidden />
                        {tx("ללא אייקון")}
                    </button>
                </div>
            }>
            <div className="relative mb-3">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" strokeWidth={ICON_STROKE} aria-hidden />
                <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={tx("חיפוש אייקון...")} aria-label={tx("חיפוש אייקון")}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white pe-3 ps-9 text-[15px] text-slate-900 placeholder:text-slate-400 hover:border-slate-300 focus:border-blue-500" />
            </div>
            {!q && (
                <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
                    {[{ id: "all" as const, label: tx("הכול") }, ...groups.map(g => ({ id: g.domain, label: domainLabel(g.domain) }))].map(c => (
                        <button key={c.id} type="button" onClick={() => setGroup(c.id)} aria-pressed={group === c.id}
                            className={cn("h-9 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-bold transition",
                                group === c.id ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300")}>
                            {c.label}
                        </button>
                    ))}
                </div>
            )}
            {q && found.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">{tx("לא נמצא אייקון — נסו מילה אחרת")}</p>
            ) : (
                <div className="space-y-4">
                    {shown.map(g => (
                        <section key={g.domain ?? "found"}>
                            {g.domain && group === "all" && <h4 className="mb-2 text-xs font-bold text-slate-500">{domainLabel(g.domain)}</h4>}
                            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                                {g.keys.map(k => {
                                    const on = k === current;
                                    return (
                                        <button key={k} type="button" onClick={() => pick(k)} aria-pressed={on} title={iconLabel(k)}
                                            className={cn("relative flex min-h-[4.5rem] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition",
                                                on ? "border-blue-500 bg-blue-50 text-blue-700 ring-1 ring-blue-500/40" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50")}>
                                            <IconGlyph iconKey={k} className={cn("size-6", on ? "text-blue-600" : "text-slate-600")} />
                                            <span className="line-clamp-2 text-[11px] font-semibold leading-tight">{iconLabel(k)}</span>
                                            {on && (
                                                <span className="absolute -top-1.5 -end-1.5 grid size-5 place-items-center rounded-full bg-blue-600 text-white ring-2 ring-white">
                                                    <Check className="size-3" strokeWidth={3} aria-hidden />
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    ))}
                </div>
            )}
        </BottomSheet>
    );
}
