import { CircleCheck, CircleX, Clock, TriangleAlert, type LucideIcon } from "lucide-react";
import { tx } from "@/lib/i18n";

// Single source of truth for appointment status → color/label/icon.
// Values must match the DB CheckConstraint in app/models/appointment.py exactly
// ('scheduled','done','canceled','no_show') — a spelling drift here silently
// breaks color-matching without any visible error.
export type AppointmentStatus = "scheduled" | "done" | "canceled" | "no_show";

// the icon is a Lucide icon, never an emoji (BizControl 2.0)
export const STATUS_META: Record<AppointmentStatus, { color: string; label: string; Icon: LucideIcon }> = {
    scheduled: { color: "#3b82f6", label: "מתוכנן", Icon: Clock },
    done:      { color: "#10b981", label: "בוצע",   Icon: CircleCheck },
    canceled:  { color: "#ef4444", label: "בוטל",   Icon: CircleX },
    no_show:   { color: "#f59e0b", label: "לא הגיע", Icon: TriangleAlert },
};

/** The status's color, icon and label — the label in the user's language (lib/i18n tx). */
export function statusMeta(status: string | undefined | null) {
    const meta = STATUS_META[(status as AppointmentStatus)] || STATUS_META.scheduled;
    return { ...meta, label: tx(meta.label) };
}
