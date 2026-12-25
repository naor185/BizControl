// What every sandbox test shares: the demo user's sign-in, the fixed clock, and the browser's network wall.
//   - Sign-in: a made-up token per kind of user (never signed — the local stand-in reads only its role).
//   - The clock: "now" is data.mjs's NOW, so a screenshot of a run looks like the last one.
//   - The wall: the browser may reach this machine only (and Google's font files, so the screens look as they do);
//     a request to a production address is answered by the local stand-in ("redirected" — written down, it never
//     leaves); anything else is refused ("blocked") and fails the test. Service workers are off (the config).
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { NOW, USERS, CUSTOMER, STUDIO } from "./data.mjs";

export const WEB = process.env.SANDBOX_WEB_ORIGIN || "http://localhost:3200";
export const BIZFIND = process.env.SANDBOX_BIZFIND_ORIGIN || "http://localhost:3201";
export const MOCK = process.env.SANDBOX_MOCK_ORIGIN || "http://127.0.0.1:4010";
export const RUN_DIR = process.env.SANDBOX_RUN_DIR || path.resolve("test-results", "sandbox");

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const FONTS = new Set(["fonts.googleapis.com", "fonts.gstatic.com"]);
const PRODUCTION = new Set(["web-production-68695.up.railway.app", "api.biz-control.com", "biz-control.com", "www.biz-control.com",
    "find.biz-control.com", "bizcontrol-seven.vercel.app"]);

const PLACEHOLDER_IMAGE = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900"><rect width="100%" height="100%" fill="#d4d9df"/></svg>`;

export type Role = "owner" | "admin" | "artist" | "staff" | "superadmin" | "customer" | "guest";

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
export function tokenFor(role: Role): string | null {
    if (role === "guest") return null;
    const exp = 4102444800;                                              // 2100 — a test token never runs out
    if (role === "customer") return `${b64({ alg: "none", typ: "JWT" })}.${b64({ customer_id: CUSTOMER.id, exp })}.sandbox`;
    const u = USERS[role];
    return `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: u.id, user_id: u.id, studio_id: STUDIO.id, role, exp })}.sandbox`;
}

export type Wall = { redirected: string[]; blocked: string[]; unmocked: string[]; pageErrors: string[]; failed: string[]; images: string[] };

/** The network wall, the clock and the sign-in on a fresh context — before any page script runs */
export async function prepare(context: BrowserContext, role: Role): Promise<Wall> {
    const wall: Wall = { redirected: [], blocked: [], unmocked: [], pageErrors: [], failed: [], images: [] };
    await context.route("**/*", async (route) => {
        const raw = route.request().url();
        let u: URL;
        try { u = new URL(raw); } catch { return route.continue(); }
        if (!/^https?:$/.test(u.protocol) || LOCAL.has(u.hostname) || FONTS.has(u.hostname)) return route.continue();
        if (PRODUCTION.has(u.hostname)) {
            wall.redirected.push(`${u.hostname}${u.pathname}`);
            const response = await route.fetch({ url: MOCK + u.pathname + u.search });
            return route.fulfill({ response });
        }
        // a picture from an outside site (BizFind's stock photos) — a plain local stand-in image, written down; the
        // request never leaves
        if (route.request().resourceType() === "image") {
            wall.images.push(u.hostname);
            return route.fulfill({ status: 200, contentType: "image/svg+xml", body: PLACEHOLDER_IMAGE });
        }
        wall.blocked.push(raw);
        return route.abort("blockedbyclient");
    });
    await context.addInitScript(({ now }) => {
        const fixed = new Date(now).getTime();
        const Real = Date;
        // @ts-expect-error — a Date whose "now" is fixed; everything else is the real Date
        globalThis.Date = class extends Real {
            constructor(...a: ConstructorParameters<typeof Date>) { super(...((a.length ? a : [fixed]) as [number])); }
            static now() { return fixed; }
        };
        try { localStorage.setItem("viki_popups", "0"); } catch { /* storage off — fine */ }
    }, { now: NOW });
    const token = tokenFor(role);
    if (token) {
        await context.addInitScript(({ t, role, customer }) => {
            if (role === "customer") {
                localStorage.setItem("biz_customer_token", t);
                localStorage.setItem("biz_customer", JSON.stringify(customer));
            } else {
                localStorage.setItem("bizcontrol_token", t);
            }
        }, { t: token, role, customer: CUSTOMER });
    }
    return wall;
}

/** Watch a page: page errors and the stand-in's "no answer" replies */
export function watch(page: Page, wall: Wall) {
    page.on("pageerror", (e) => wall.pageErrors.push(String(e).slice(0, 300)));
    page.on("response", (r) => {
        if (r.headers()["x-sandbox"] === "unmocked") wall.unmocked.push(new URL(r.url()).pathname);
    });
    page.on("requestfailed", (r) => {
        const why = r.failure()?.errorText || "";
        if (!why.includes("BLOCKED_BY_CLIENT")) wall.failed.push(`${new URL(r.url()).pathname} (${why})`);
    });
}

/** A page settled: the network quiet, fonts in, a moment for what animates in */
export async function settle(page: Page) {
    await page.waitForLoadState("networkidle", { timeout: 25_000 }).catch(() => {});
    await page.evaluate(() => document.fonts?.ready).catch(() => {});
    await page.waitForTimeout(900);
}

/** One line of the run's results (results.jsonl — the tracker is made from it) */
export function record(row: Record<string, unknown>) {
    fs.mkdirSync(RUN_DIR, { recursive: true });
    fs.appendFileSync(path.join(RUN_DIR, "results.jsonl"), JSON.stringify({ at: new Date().toISOString(), ...row }) + "\n");
}

export const test = base;
export { expect };
