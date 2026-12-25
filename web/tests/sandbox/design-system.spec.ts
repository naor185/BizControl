// The design system's own checks (Phase 1 — /design-system, the showcase): in the chosen direction and in the
// superadmin's theme as set today, on a computer and a phone —
//   every field has its label, every button its name; the token pairs read (4.5:1); nothing scrolls sideways (320, 390,
//   1440); a window is a real dialog: focus inside, Escape closes it, focus back where it was; keyboard focus shows.
// And its screenshots — the approved look's baseline.
import { WEB, expect, prepare, record, settle, test, watch } from "./support";

async function open(page: import("@playwright/test").Page, theme: "chosen" | "current") {
    await page.goto(`${WEB}/design-system`);
    await settle(page);
    if (theme === "current") { await page.getByRole("tab", { name: "כמו בסופר אדמין היום" }).click(); await page.waitForTimeout(400); }
}

for (const theme of ["chosen", "current"] as const) {
    test(`design system — ${theme === "chosen" ? "Deep Green" : "the superadmin's theme today"}`, async ({ context, page }, info) => {
        const wall = await prepare(context, "guest"); watch(page, wall);
        await open(page, theme);

        const a11y = await page.evaluate(() => {
            const named = (el: Element) => !!((el.getAttribute("aria-label") || "").trim() || (el.textContent || "").trim() || el.getAttribute("title"));
            const fields = [...document.querySelectorAll("input, select, textarea")].filter(el => (el as HTMLInputElement).type !== "hidden");
            const unlabeled = fields.filter(el => !(el.id && document.querySelector(`label[for="${el.id}"]`)) && !el.getAttribute("aria-label"))
                .map(el => el.outerHTML.slice(0, 80));
            const nameless = [...document.querySelectorAll("button, [role=tab], a[href]")].filter(el => !named(el)).map(el => el.outerHTML.slice(0, 80));
            // the token pairs as the page paints them
            const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
            const probe = document.createElement("div");
            document.body.appendChild(probe);
            const paint = (c: string) => { probe.style.color = c; const m = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g)!.map(Number); return m.slice(0, 3); };
            const lum = ([r, g, b]: number[]) => [r, g, b].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; })
                .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
            const ratio = (a: string, b: string) => { const [x, y] = [lum(paint(a)), lum(paint(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
            const pairs: Record<string, number> = {
                "ink on surface": ratio(css("--foreground"), css("--surface")),
                "ink-muted on surface": ratio(css("--foreground-muted"), css("--surface")),
                "on-brand on brand": ratio(css("--on-primary"), css("--primary")),
                "brand-text on surface": ratio(css("--primary-text"), css("--surface")),
                "success on its soft": ratio(css("--success"), css("--success-soft")),
                "warning on its soft": ratio(css("--warning"), css("--warning-soft")),
                "danger on its soft": ratio(css("--danger"), css("--danger-soft")),
                "info on its soft": ratio(css("--info"), css("--info-soft")),
            };
            probe.remove();
            return { unlabeled, nameless, pairs, dir: document.documentElement.dir, primary: css("--primary") };
        });
        expect(a11y.dir).toBe("rtl");
        expect(a11y.unlabeled, "fields without a label").toEqual([]);
        expect(a11y.nameless, "buttons/links without a name").toEqual([]);
        for (const [pair, r] of Object.entries(a11y.pairs)) expect(r, `${pair}: ${r.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);

        // nothing scrolls sideways — the phone's sizes and the computer's
        const widths = info.project.name === "mobile" ? [320, 390] : [1440];
        for (const w of widths) {
            await page.setViewportSize({ width: w, height: 844 });
            await page.waitForTimeout(200);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways at ${w}`).toBeLessThanOrEqual(0);
        }
        await page.setViewportSize(info.project.name === "mobile" ? { width: 390, height: 844 } : { width: 1440, height: 900 });

        // a window: a real dialog, focus inside, Escape closes, focus back
        const trigger = page.getByRole("button", { name: "קביעת תור חדש" });
        await trigger.click();
        const dialog = page.getByRole("dialog", { name: "קביעת תור חדש" });
        await expect(dialog).toBeVisible();
        expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]")), "focus inside the window").toBe(true);
        if (theme === "chosen") await expect(page).toHaveScreenshot(`design-system-modal--${theme}.png`, { timeout: 30_000 });
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(trigger).toBeFocused();

        // keyboard focus shows on a button
        await trigger.focus();
        await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");
        const outline = await trigger.evaluate(el => getComputedStyle(el).outlineStyle);
        expect(outline, "a visible focus ring").not.toBe("none");

        await page.evaluate(() => window.scrollTo(0, 0));
        await expect(page).toHaveScreenshot(`design-system--${theme}.png`, { fullPage: true, timeout: 30_000 });
        record({ type: "design-system", project: info.project.name, theme, primary: a11y.primary, pairs: a11y.pairs,
            blocked: wall.blocked, pageErrors: wall.pageErrors });
        expect(wall.pageErrors).toEqual([]);
        expect(wall.blocked).toEqual([]);
    });
}
