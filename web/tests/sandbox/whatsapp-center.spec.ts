// The superadmin's WhatsApp center: every tab opens, nothing is wider than the screen, and Green API can't be turned
// off while something is missing. Against the local stand-in — nothing is sent.
import { WEB, expect, prepare, settle, test, watch } from "./support";

test("the WhatsApp center", async ({ context, page }, info) => {
    const wall = await prepare(context, "superadmin"); watch(page, wall);
    await page.goto(`${WEB}/admin/whatsapp`); await settle(page);
    await expect(page.getByRole("button", { name: "לכבות את Green API" })).toBeDisabled();
    for (const [tab, seen] of [["מצב", "החיבור ל-Meta"], ["מספרים ועסקים", "חיבור מספר"], ["תבניות", "מה העסקים שולחים בפועל"], ["בדיקה ומסירה", "מעקב מסירה"]]) {
        await page.getByRole("tab", { name: tab, exact: true }).click();
        await expect(page.getByRole("heading", { name: seen, exact: true })).toBeVisible();
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(wide, `${tab} is wider than the screen`).toBeLessThanOrEqual(1);
        if (process.env.WA_SHOTS) await page.screenshot({ path: `${process.env.WA_SHOTS}/${info.project.name}-${tab}.png`, fullPage: true });
    }
    expect(wall.pageErrors).toEqual([]);
    expect(wall.blocked).toEqual([]);
});
