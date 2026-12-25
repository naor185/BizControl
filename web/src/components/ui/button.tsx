import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

// The design system's button (BizControl 2.0, DESIGN-SYSTEM.md). One brand fill for the main action of a screen, a
// quiet outline for the rest, a ghost for low-key ones, red only for what destroys. 44px tall by default — a finger's
// size; sm (36px) for dense desktop rows only. Colours only through the tokens, so the superadmin's brand flows in.
const buttonVariants = cva(
    "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control font-semibold transition-colors " +
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text " +
    "disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0",
    {
        variants: {
            variant: {
                primary: "bg-brand text-on-brand hover:bg-brand-hover",
                secondary: "border border-line bg-surface text-ink hover:bg-surface-muted",
                ghost: "text-brand-text hover:bg-brand-soft",
                quiet: "text-ink-muted hover:bg-surface-muted hover:text-ink",
                danger: "border border-danger/25 bg-surface text-danger hover:bg-danger-soft",
                "danger-solid": "bg-danger text-white hover:bg-danger/90",
                link: "h-auto px-0 text-brand-text underline-offset-4 hover:underline",
            },
            size: {
                sm: "h-9 px-3 text-small [&_svg]:size-4",
                md: "h-11 px-4 text-body [&_svg]:size-4.5",
                lg: "h-12 px-5 text-body [&_svg]:size-5",
                icon: "size-11 [&_svg]:size-5",
                "icon-sm": "size-9 [&_svg]:size-4.5",
            },
            block: { true: "w-full" },
        },
        defaultVariants: { variant: "primary", size: "md" },
    }
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
    /** busy — the label stays, a spinner joins it, the button can't be pressed twice */
    loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ className, variant, size, block, loading, children, disabled, type = "button", ...props }, ref) => (
        <button ref={ref} type={type} className={cn(buttonVariants({ variant, size, block }), className)}
            disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
            {loading && <LoaderCircle className="animate-spin" aria-hidden />}
            {children}
        </button>
    )
);
Button.displayName = "Button";

/** A button that is only an icon — its name for a screen reader is required */
const IconButton = React.forwardRef<HTMLButtonElement, Omit<ButtonProps, "size"> & { label: string; size?: "icon" | "icon-sm" }>(
    ({ label, size = "icon", variant = "quiet", ...props }, ref) => (
        <Button ref={ref} size={size} variant={variant} aria-label={label} title={label} {...props} />
    )
);
IconButton.displayName = "IconButton";

export { Button, IconButton, buttonVariants };
