// The marketing site's product pictures (web/public/site) — real screens of the app, taken here in the isolated test
// environment with its made-up data only (data.mjs), sharp (twice the pixels), with no toast or pop-in over them.
// Run on purpose only, when the screens changed and the site's pictures should follow (in the chosen colours):
//   SITE_SHOTS=1 SANDBOX_THEME=chosen node tests/sandbox/run.mjs --grep "site shot" --project desktop
// then turn the PNGs into the site's WebP files (scripts/site-shots-webp.py).
import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { PRODUCTS, STUDIO } from "./data.mjs";
import { BIZFIND, WEB, expect, prepare, settle, test, watch } from "./support";

const OUT = path.resolve("test-results", "site-shots");
// the dev badge, the bell's pop-up (ToastContainer) and the toast region (ui/toast) — over a screen, not part of it
const HIDE = String.raw`nextjs-portal, .fixed.z-\[200\], .fixed.z-\[9999\] { display: none !important; }
  * { caret-color: transparent !important; }`;

type Shot = { name: string; app: "web" | "bizfind"; url: string; w: number; h: number; scale: number; mobile?: boolean; role?: "owner" | "guest";
    prep?: (page: Page) => Promise<void> };
const tap = (text: string) => async (page: Page) => { await page.getByText(text, { exact: true }).first().click({ timeout: 8000 }).catch(() => {}); };
const SHOTS: Shot[] = [
    { name: "calendar-desktop", app: "web", url: "/calendar", w: 1440, h: 900, scale: 2 },
    { name: "dashboard-desktop", app: "web", url: "/dashboard", w: 1440, h: 900, scale: 2 },
    { name: "pos-desktop", app: "web", url: "/pos", w: 1440, h: 900, scale: 2,
      prep: async (page) => { for (const p of PRODUCTS.slice(0, 2)) await tap(String(p.name))(page); } },
    { name: "messages-desktop", app: "web", url: "/message-templates", w: 1440, h: 900, scale: 2 },
    { name: "clients-desktop", app: "web", url: "/clients", w: 1440, h: 900, scale: 2 },
    { name: "calendar-phone", app: "web", url: "/calendar", w: 390, h: 844, scale: 3, mobile: true },
    { name: "dashboard-phone", app: "web", url: "/dashboard", w: 390, h: 844, scale: 3, mobile: true },
    // the business's page from its name down (a demo business has no cover picture)
    { name: "bizfind-business-phone", app: "bizfind", url: `/b/${STUDIO.slug}`, w: 390, h: 844, scale: 3, mobile: true, role: "guest",
      prep: async (page) => { await page.mouse.wheel(0, 250); } },
    { name: "bizfind-home-phone", app: "bizfind", url: "/", w: 390, h: 844, scale: 3, mobile: true, role: "guest", prep: tap("אחר כך") },
];

// The site itself — each page whole, on a computer and a phone, for a look before a release; and the gate: a visitor
// stays on the site, a signed-in owner opening "/" lands on the calendar as before.
//   SITE_REVIEW=1 SANDBOX_THEME=chosen node tests/sandbox/run.mjs --grep "site page"
const PAGES = ["/", "/features", "/advertise", "/pricing", "/download"];
test.describe("site page", () => {
    test.skip(!process.env.SITE_REVIEW, "only for a look at the site (SITE_REVIEW=1)");
    for (const url of PAGES) {
        test(`site page ${url}`, async ({ context, page }, info) => {
            const wall = await prepare(context, "guest");
            watch(page, wall);
            await page.goto(WEB + url, { waitUntil: "domcontentloaded", timeout: 90_000 });
            await settle(page);
            expect(new URL(page.url()).pathname, "a visitor stays on the site").toBe(url);
            // a whole-page picture doesn't scroll, so the page is scrolled through first — the pictures further down
            // (loading="lazy") load as a visitor's would — then back to the top, every picture decoded
            const unloaded = await page.evaluate(async () => {
                const step = window.innerHeight * 0.8;
                // "instant": the app's smooth scrolling (globals.css) would still be on its way when the next step comes
                for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
                    window.scrollTo({ top: y, behavior: "instant" });
                    await new Promise(r => setTimeout(r, 150));
                }
                window.scrollTo({ top: 0, behavior: "instant" });
                const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
                await Promise.all([...document.querySelectorAll("img")].map(i => Promise.race([i.decode().catch(() => null), wait(4000)])));
                return [...document.querySelectorAll("img")].filter(i => !i.naturalWidth).map(i => i.getAttribute("src"));
            });
            await page.waitForLoadState("networkidle").catch(() => {});
            const dir = path.resolve("test-results", "site-review", info.project.name);
            fs.mkdirSync(dir, { recursive: true });
            await page.screenshot({ path: path.join(dir, `${url === "/" ? "home" : url.slice(1)}.png`), fullPage: true, animations: "disabled" });
            expect(unloaded, "every picture loaded").toEqual([]);
            const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            expect(wide, "nothing sticks out sideways").toBeLessThanOrEqual(1);
            expect(wall.pageErrors, "no page errors").toEqual([]);
            expect(wall.blocked, "a request tried to leave this machine").toEqual([]);
        });
    }
    test("site page / signed in → the calendar", async ({ context, page }) => {
        const wall = await prepare(context, "owner");
        await page.goto(WEB + "/", { waitUntil: "domcontentloaded", timeout: 90_000 });
        await page.waitForURL(/\/calendar/, { timeout: 30_000 });
        expect(wall.blocked).toEqual([]);
    });
    test("site page /pricing signed in → stays (an owner may read the prices)", async ({ context, page }) => {
        await prepare(context, "owner");
        await page.goto(WEB + "/pricing", { waitUntil: "domcontentloaded", timeout: 90_000 });
        await settle(page);
        expect(new URL(page.url()).pathname).toBe("/pricing");
    });
    test("site page in the app → the calendar", async ({ context, page }) => {
        await prepare(context, "guest");
        await context.addInitScript(() => { (window as unknown as { Capacitor: object }).Capacitor = { isNativePlatform: () => true, platform: "ios" }; });
        await page.goto(WEB + "/pricing", { waitUntil: "domcontentloaded", timeout: 90_000 });
        await page.waitForURL(/\/calendar/, { timeout: 30_000 });
    });
});

test.describe("site shot", () => {
    test.skip(!process.env.SITE_SHOTS, "only when the site's pictures are being remade (SITE_SHOTS=1)");
    for (const s of SHOTS) {
        test(`site shot ${s.name}`, async ({ browser }) => {
            const context = await browser.newContext({
                viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale, isMobile: !!s.mobile, hasTouch: !!s.mobile,
                locale: "he-IL", timezoneId: "Asia/Jerusalem", colorScheme: "light", serviceWorkers: "block",
            });
            const wall = await prepare(context, s.role || "owner");
            const page = await context.newPage();
            watch(page, wall);
            await page.goto((s.app === "web" ? WEB : BIZFIND) + s.url, { waitUntil: "domcontentloaded", timeout: 90_000 });
            await settle(page);
            if (s.prep) { await s.prep(page); await page.waitForTimeout(600); }
            await page.addStyleTag({ content: HIDE });
            await page.waitForTimeout(1200);
            fs.mkdirSync(OUT, { recursive: true });
            await page.screenshot({ path: path.join(OUT, `${s.name}.png`), animations: "disabled" });
            await context.close();
            expect(wall.blocked, "a request tried to leave this machine").toEqual([]);
        });
    }
});
