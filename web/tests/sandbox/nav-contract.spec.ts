// What each kind of user can reach from the menus — the computer's side menu, the phone's bottom bar, and the business
// menu (the page, the phone's sheet). Written once (nav-contract.json, from the code before Phase 2) and compared after:
// a redesign of the menus must not add, drop or move anyone's way in. A change here is a decision, never a side effect.
import fs from "node:fs";
import path from "node:path";
import { WEB, expect, prepare, settle, test, watch, type Role } from "./support";

const FILE = path.join(__dirname, "nav-contract.json");
const ROLES: Role[] = ["owner", "admin", "artist", "staff"];

async function menus(page: import("@playwright/test").Page, mobile: boolean) {
    await page.goto(`${WEB}/calendar`);
    await settle(page);
    const hrefs = (sel: string) => page.locator(sel).evaluateAll(as => as.map(a => (a as HTMLAnchorElement).getAttribute("href")));
    if (!mobile) {
        const side = await hrefs("aside nav a[href]");
        await page.goto(`${WEB}/business`);
        await settle(page);
        const business = await hrefs("main a[href]");
        return { side, business: [...new Set(business)].sort() };
    }
    const bar = await hrefs("nav[data-nav='bottom'] a[href], nav.fixed.bottom-0 a[href]");
    const sheetButton = page.locator("button[aria-controls='mobile-business-sheet']");
    // the sheet's categories and how many screens each opens (the screens themselves are the business page's — the same
    // list, lib/businessSections — compared on the computer); read from the page, not by opening each
    const has = (await sheetButton.count()) > 0;
    let sheet: string[] = [];
    if (has) {
        await sheetButton.dispatchEvent("click");
        await page.waitForTimeout(1200);
        sheet = await page.locator("#mobile-business-sheet button").evaluateAll(bs => bs
            .map(b => (b.textContent || "").replace(/\s+/g, " ").trim())
            .filter(t => /מסך אחד|מסכים/.test(t)));
    }
    return { bar: [...new Set(bar)], hasBusinessSheet: has, sheet };
}

test("who reaches what from the menus — unchanged", async ({ browser }, info) => {
    test.setTimeout(420_000);                                        // four users, each loading the calendar and the menus
    const mobile = info.project.name === "mobile";
    const seen: Record<string, unknown> = {};
    for (const role of ROLES) {
        const context = await browser.newContext(info.project.use);
        const page = await context.newPage();
        const wall = await prepare(context, role); watch(page, wall);
        seen[role] = await menus(page, mobile);
        expect(wall.blocked).toEqual([]);
        await context.close();
    }
    const all = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {};
    if (!all[info.project.name]) {
        all[info.project.name] = seen;                                // the first run: the code as it is — the contract
        fs.writeFileSync(FILE, JSON.stringify(all, null, 2) + "\n");
        test.info().annotations.push({ type: "contract", description: "written" });
        return;
    }
    expect(seen).toEqual(all[info.project.name]);
});
