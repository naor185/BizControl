import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge has to know the design system's own names (globals.css @theme — BizControl 2.0): "text-small" is a
// size, not a colour, so "text-small text-success" keeps both (it dropped the size, 2026-12-25); the corners and
// shadows likewise.
const twMerge = extendTailwindMerge({
    extend: {
        classGroups: {
            "font-size": [{ text: ["display", "title", "heading", "body", "small", "caption"] }],
            rounded: [{ rounded: ["control", "card", "dialog"] }],
            shadow: [{ shadow: ["raised", "overlay"] }],
        },
    },
});

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}
