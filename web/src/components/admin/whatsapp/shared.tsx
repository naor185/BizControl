"use client";

import { CheckCircle2, Circle } from "lucide-react";
import { tx } from "@/lib/i18n";
// What the WhatsApp center's parts share — the server's answer (GET /api/admin/whatsapp) and the small pieces.

export type Check = { key: string; ok: boolean; label: string; detail: string };
export type Tpl = {
    key: string; label: string; lang: "he" | "en"; text: string; status: string | null; reason: string | null;
    ready: boolean; moved_to: string | null;
};
/** A text the businesses really send, word for word — what Meta is asked to approve. */
export type Wording = { name: string; label: string; text: string; count: number; status: string | null; reason: string | null; moved_to: string | null; ready: boolean };
export type WaNumber = {
    id: string; studio_id: string | null; studio_name: string | null; waba_id: string; phone_number_id: string;
    own_token: boolean; active: boolean; checked_at: string | null; last_error: string | null;
    state: Partial<Record<"display_phone_number" | "verified_name" | "quality_rating" | "status" | "name_status" | "limit" | "review" | "verification", string | null>>;
    checks: Check[]; templates: Tpl[]; wordings: Wording[];
};
export type Provider = "meta" | "meta_platform" | "green" | "green_platform" | "none";
export type Overview = {
    secrets: Record<"token" | "app_secret" | "verify_token", boolean>; webhook_url: string; webhook_at: string | null; webhook_connected: boolean;
    green_off: boolean; platform_serves: boolean; stopped: boolean; numbers: WaNumber[];
    businesses: { id: string; name: string; sent_30d: number; provider: Provider }[];
    coverage: { kind: string; label: string; count: number; template: string | null; marketing: boolean; by_email: boolean }[];
    readiness: Check[];
};
/** Runs an action, shows what went wrong, and reloads the picture. */
export type Act = (key: string, path: string, method: "POST" | "PUT" | "DELETE", body?: unknown) => Promise<unknown | null>;
export type PartProps = { data: Overview; act: Act; busy: string | null };

export const box = "bg-white border border-slate-200 rounded-2xl p-5";
export const input = "w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-slate-300";
export const primary = "px-4 py-2 rounded-xl text-sm font-bold bg-slate-900 text-white hover:bg-slate-700 disabled:opacity-40";
export const second = "px-3 py-2 rounded-xl text-sm font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40";

export const numberName = (n: WaNumber) => n.studio_name ?? tx("BizControl — קודי אימות והודעות החברה");

export function CheckList({ checks }: { checks: Check[] }) {
    return (
        <ul className="space-y-2">
            {checks.map(c => (
                <li key={c.key} className="flex items-start gap-2 text-sm">
                    {c.ok ? <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600" aria-label={tx("תקין")} />
                        : <Circle className="h-4 w-4 mt-0.5 shrink-0 text-slate-400" aria-label={tx("חסר")} />}
                    <span className={c.ok ? "text-slate-700" : "text-slate-900 font-semibold"}>
                        {tx(c.label)}
                        {!c.ok && c.detail && <span className="block text-xs font-normal text-slate-500">{tx(c.detail)}</span>}
                    </span>
                </li>
            ))}
        </ul>
    );
}

export function Pill({ tone, children }: { tone: "good" | "warn" | "bad" | "plain"; children: React.ReactNode }) {
    const cls = { good: "bg-emerald-50 text-emerald-700", warn: "bg-amber-50 text-amber-800", bad: "bg-rose-50 text-rose-700", plain: "bg-slate-100 text-slate-600" }[tone];
    return <span className={`inline-block text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${cls}`}>{children}</span>;
}
