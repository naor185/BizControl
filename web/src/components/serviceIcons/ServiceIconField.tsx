"use client";

import { useState } from "react";
import { Ban, CircleCheck, Pencil, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { ICON_STROKE } from "@/lib/design";
import { cn } from "@/lib/utils";
import { tx } from "@/lib/i18n";
import { domainOf, isIconKey, resolveServiceIcon, type IconKey, type IconMode } from "@/lib/serviceIcons/resolve";
import { IconTile } from "./ServiceIcon";
import IconPicker from "./IconPicker";

// "אייקון השירות" in the service form (the owner's mockup, 2026-12-18): the icon the system picked as the owner types
// the name and the category — "נבחר אוטומטית" — with "שנה אייקון" / "הסר אייקון", and one tap back to the automatic
// one. Nothing to fill in: a new service gets its icon by itself.
export default function ServiceIconField({ name, category, businessType, mode, iconKey, showIcons, onChange }: {
    name: string;
    category: string;
    businessType?: string | null;
    mode: IconMode;
    iconKey: string | null;
    /** the business shows icons (settings) — off: said here, the choice is still kept */
    showIcons: boolean;
    onChange: (mode: IconMode, key: IconKey | null) => void;
}) {
    const [picking, setPicking] = useState(false);
    const auto = resolveServiceIcon(name, category, businessType).key;
    const custom = mode === "custom" && isIconKey(iconKey) ? iconKey : null;
    const shown = mode === "none" ? null : custom ?? auto;

    const status = mode === "none"
        ? { icon: Ban, text: tx("ללא אייקון"), look: "bg-slate-100 text-slate-600" }
        : custom
            ? { icon: Pencil, text: tx("נבחר ידנית"), look: "bg-blue-50 text-blue-700" }
            : { icon: CircleCheck, text: tx("נבחר אוטומטית"), look: "bg-emerald-50 text-emerald-700" };
    const Status = status.icon;

    return (
        <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-b from-emerald-50/50 to-white p-3.5">
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Sparkles className="size-4 text-emerald-600" strokeWidth={ICON_STROKE} aria-hidden />
                {tx("אייקון השירות")}
            </div>
            <div className="flex items-center gap-3">
                {shown ? <IconTile iconKey={shown} size="lg" className="bg-white shadow-sm" /> : (
                    <span className="grid size-16 shrink-0 place-items-center rounded-2xl border-2 border-dashed border-slate-200 text-slate-300">
                        <Ban className="size-7" strokeWidth={ICON_STROKE} aria-hidden />
                    </span>
                )}
                <div className="min-w-0 flex-1">
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold", status.look)}>
                        <Status className="size-3.5" strokeWidth={2.25} aria-hidden />{status.text}
                    </span>
                    <p className="mt-1 text-xs leading-snug text-slate-500">
                        {mode === "auto" ? tx("בהתאם לשם השירות והקטגוריה — מתעדכן לבד") : mode === "none" ? tx("השירות יוצג בלי אייקון") : tx("הבחירה שלך נשמרת גם אם השם משתנה")}
                    </p>
                </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => setPicking(true)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    <Pencil className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden />{tx("שנה אייקון")}
                </button>
                {mode !== "none" && (
                    <button type="button" onClick={() => onChange("none", null)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                        <Trash2 className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden />{tx("הסר אייקון")}
                    </button>
                )}
                {mode !== "auto" && (
                    <button type="button" onClick={() => onChange("auto", null)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
                        <RotateCcw className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden />{tx("חזרה לבחירה אוטומטית")}
                    </button>
                )}
            </div>
            {!showIcons && (
                <p className="mt-2 text-xs text-amber-700">{tx("האייקונים מוסתרים כרגע בהגדרות העסק — הבחירה נשמרת ותחזור כשיופעלו")}</p>
            )}
            {picking && (
                <IconPicker open onClose={() => setPicking(false)} mode={mode} iconKey={custom} autoKey={auto}
                    field={domainOf(businessType)} onPick={onChange} />
            )}
        </div>
    );
}
