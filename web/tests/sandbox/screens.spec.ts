// Every route as its user sees it — a computer (1440×900) and a phone (390×844), the projects of
// playwright.sandbox.config.ts. A screen's whole page is kept as its baseline; a later run compares to it (the
// before/after of the redesign). A redirect is checked where it lands. Each test fails if anything tried to leave
// this machine; what the stand-in had no answer for, and page errors, are written down for the tracker.
import { ROUTES, ROLE_VIEWS } from "./routes.mjs";
import { BIZFIND, WEB, expect, prepare, record, settle, test, watch, type Role } from "./support";

type R = { app: "web" | "bizfind"; route: string; url: string; role: Role; kind: string; to?: string; view?: string; moving?: boolean };
// screens that never stand still (an animated background, a running clock) — compared roughly
const MOVING = new Set(["/login", "/auto-login", "/clock/[code]"]);
const shotName = (r: R) => `${r.app}${r.route === "/" ? "-home" : r.route.replace(/[[\]]/g, "").replace(/\//g, "-")}${r.view ? `--${r.view}` : ""}.png`;

for (const r of [...(ROUTES as R[]), ...(ROLE_VIEWS as R[])]) {
    test(`${r.app} ${r.route}${r.view ? ` (${r.view})` : ""}`, async ({ context, page }, info) => {
        const wall = await prepare(context, r.role);
        watch(page, wall);
        const origin = r.app === "web" ? WEB : BIZFIND;
        const started = Date.now();
        let status: number | null = null;
        let finalUrl = "";
        try {
            const res = await page.goto(origin + r.url, { waitUntil: "domcontentloaded", timeout: 60_000 });
            status = res?.status() ?? null;
            await settle(page);
            finalUrl = page.url().replace(origin, "");
            if (r.kind !== "redirect") {
                await expect(page).toHaveScreenshot(shotName(r), { fullPage: true, timeout: 30_000,
                    ...(r.app === "web" && MOVING.has(r.route) ? { maxDiffPixelRatio: 0.08 } : {}) });
            }
        } finally {
            record({ type: "screen", project: info.project.name, app: r.app, route: r.route, view: r.view || null, role: r.role,
                kind: r.kind, url: r.url, status, finalUrl, expectedTo: r.to || null, ms: Date.now() - started,
                shot: r.kind === "redirect" ? null : shotName(r), blocked: wall.blocked, redirected: [...new Set(wall.redirected)],
                unmocked: [...new Set(wall.unmocked)], pageErrors: wall.pageErrors, failed: [...new Set(wall.failed)],
                images: [...new Set(wall.images)] });
        }
        expect(wall.blocked, "a request tried to leave this machine").toEqual([]);
    });
}
