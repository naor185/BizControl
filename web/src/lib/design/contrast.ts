// Readable colours from whatever the superadmin picks (the design system, BizControl 2.0 — 2026-12-25). The brand colour
// stays the superadmin's; from it the system works out two things a screen needs and a colour can't promise by itself:
//   onColor(brand)            — the text that sits ON the colour (a button's label): white or dark, whichever reads
//   readableOn(brand, surface) — the colour as TEXT on a white panel (a link, a selected tab): the brand itself, or a
//                               deeper shade of it until it reads (4.5:1 — WCAG AA for body text)
// Pure — no imports: used on the server (platformThemeVars) and in the browser alike, and tested (contrast.check.mjs).

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** "#176B60" / "176b60" / "#1a6" → [r, g, b] 0..255; null when it isn't a hex colour */
export function rgb(hex: string): [number, number, number] | null {
    const m = HEX.exec((hex || "").trim());
    if (!m) return null;
    const h = m[1].length === 3 ? m[1].split("").map(c => c + c).join("") : m[1];
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

export function toHex([r, g, b]: [number, number, number]): string {
    return "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

/** WCAG relative luminance, 0 (black) .. 1 (white) */
export function luminance(hex: string): number {
    const c = rgb(hex);
    if (!c) return 0;
    const [r, g, b] = c.map(v => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 .. 21 */
export function contrast(a: string, b: string): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** `amount` (0..1) of black mixed into the colour */
export function deepen(hex: string, amount: number): string {
    const c = rgb(hex);
    return c ? toHex(c.map(v => v * (1 - amount)) as [number, number, number]) : hex;
}

export const AA = 4.5;
export const INK = "#1c2321";          // the design system's graphite text — dark text on a light brand

/** The text colour for something filled with `color`: white when it reads, else whichever of white and the dark ink
 *  reads better (a mid-tone may reach neither — then the better one) */
export function onColor(color: string): string {
    const white = contrast("#ffffff", color);
    return white >= AA || white >= contrast(INK, color) ? "#ffffff" : INK;
}

/** `color` as text on `surface`: itself when it reads, else deepened step by step until it does */
export function readableOn(color: string, surface = "#ffffff"): string {
    if (!rgb(color)) return INK;
    for (let i = 0; i <= 20; i++) {
        const c = i === 0 ? toHex(rgb(color)!) : deepen(color, i * 0.05);
        if (contrast(c, surface) >= AA) return c;
    }
    return INK;
}
