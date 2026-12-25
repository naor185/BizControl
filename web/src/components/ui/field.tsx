"use client";
import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

// Fields (BizControl 2.0, DESIGN-SYSTEM.md). <Field> gives a control its label, its hint and its error — tied to it for
// a screen reader (htmlFor, aria-describedby, aria-invalid), so no screen wires that by hand. The controls are plain
// HTML (input, textarea, select) in the system's look: 44px, a fine border, the brand's ring on focus, red on error.
// Start/end sides, never left/right — Hebrew and English alike. A date or a time is never one of these: PickerBox.

type FieldCtx = { id: string; describedBy?: string; invalid: boolean; required?: boolean };
const Ctx = React.createContext<FieldCtx | null>(null);
const useField = () => React.useContext(Ctx);

export function Field({ label, hint, error, required, className, children, id: given }: {
    label: React.ReactNode; hint?: React.ReactNode; error?: React.ReactNode; required?: boolean;
    className?: string; children: React.ReactNode; id?: string;
}) {
    const auto = React.useId();
    const id = given || `f${auto}`;
    const hintId = hint ? `${id}-hint` : undefined, errorId = error ? `${id}-error` : undefined;
    const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
    return (
        <Ctx.Provider value={{ id, describedBy, invalid: !!error, required }}>
            <div className={cn("grid gap-1.5", className)}>
                <label htmlFor={id} className="text-small font-semibold text-ink">
                    {label}{required && <span className="ms-0.5 text-danger" aria-hidden>*</span>}
                </label>
                {children}
                {error ? <p id={errorId} className="text-small text-danger">{error}</p>
                    : hint ? <p id={hintId} className="text-small text-ink-muted">{hint}</p> : null}
            </div>
        </Ctx.Provider>
    );
}

const control =
    "w-full rounded-control border border-line bg-surface px-3 text-body text-ink placeholder:text-ink-subtle transition-colors " +
    "hover:border-line-strong focus:border-brand-text focus:outline-2 focus:outline-offset-0 focus:outline-brand-soft-strong " +
    "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-muted " +
    "aria-[invalid=true]:border-danger aria-[invalid=true]:focus:outline-danger-soft";

function useControlProps<T extends { id?: string; required?: boolean }>(props: T) {
    const f = useField();
    return {
        id: props.id || f?.id,
        required: props.required ?? f?.required,
        "aria-describedby": f?.describedBy,
        "aria-invalid": f?.invalid || undefined,
    };
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
    ({ className, ...props }, ref) => (
        <input ref={ref} className={cn(control, "h-11", className)} {...props} {...useControlProps(props)} />
    )
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
    ({ className, rows = 3, ...props }, ref) => (
        <textarea ref={ref} rows={rows} className={cn(control, "min-h-24 py-2.5 leading-relaxed", className)} {...props} {...useControlProps(props)} />
    )
);
Textarea.displayName = "Textarea";

/** A short list to choose from — the device's own (a phone opens its wheel); a long or searchable one is a Menu */
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
    ({ className, children, ...props }, ref) => (
        <div className="relative">
            <select ref={ref} className={cn(control, "h-11 cursor-pointer appearance-none pe-10", className)} {...props} {...useControlProps(props)}>
                {children}
            </select>
            <ChevronDown className="pointer-events-none absolute end-3 top-1/2 size-4.5 -translate-y-1/2 text-ink-muted" aria-hidden />
        </div>
    )
);
Select.displayName = "Select";

/** A search box — the magnifier on the start side, a clear button when there's text */
export function SearchField({ value, onChange, placeholder, label, className }: {
    value: string; onChange: (v: string) => void; placeholder?: string; label: string; className?: string;
}) {
    return (
        <div className={cn("relative", className)}>
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute start-3 top-1/2 size-4.5 -translate-y-1/2 fill-none stroke-ink-muted"
                strokeWidth={1.75} strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={label}
                className={cn(control, "h-11 ps-10")} />
        </div>
    );
}
