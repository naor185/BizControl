// How the main business actions behave today — the baseline a redesigned screen must keep. Each flow is done in the
// browser against the local stand-in, and what the screen sends the server is written down (results.jsonl, type
// "flow" → BEHAVIOR.md): the request, its body, what the screen showed after. Synthetic data only; nothing is sent
// anywhere (the stand-in answers and forgets).
import type { Page, Request } from "@playwright/test";
import { APPOINTMENTS, PAY_REQUEST_ID } from "./data.mjs";
import { WEB, expect, prepare, record, settle, test, watch } from "./support";

const body = (r: Request) => { try { return r.postDataJSON(); } catch { return r.postData(); } };
const apiPath = (r: Request) => new URL(r.url()).pathname;
const sends = (page: Page, method: string, p: string) =>
    page.waitForRequest(r => r.method() === method && apiPath(r) === p, { timeout: 20_000 });

function done(name: string, project: string, steps: string[], req: Request | null, after: string, blocked: string[]) {
    record({ type: "flow", name, project, steps, request: req ? { method: req.method(), path: apiPath(req), body: body(req) } : null,
        after, blocked });
}

const first = APPOINTMENTS[0];                 // Tuesday 15.12, 09:00 — יעל פרנקו, club points, ₪1,200 to pay

test.describe("computer", () => {
    test.beforeEach(({}, info) => { test.skip(info.project.name !== "desktop", "a computer flow"); });

    test("a new appointment from the calendar", async ({ context, page }, info) => {
        const wall = await prepare(context, "owner"); watch(page, wall);
        await page.goto(`${WEB}/calendar`); await settle(page);
        await page.getByRole("button", { name: "הוספת תור" }).first().click();
        await page.getByPlaceholder("חיפוש לקוח לפי שם או טלפון...").fill("נועה");
        await page.getByText("נועה שגב", { exact: true }).last().click();          // the search's result, under the field
        await page.getByRole("button", { name: /^קעקוע/ }).first().click();
        await page.getByRole("dialog").getByRole("combobox", { name: "איש צוות" }).selectOption({ label: "דנה כהן" });   // a team of four — the window asks
        const sent = sends(page, "POST", "/api/appointments");
        await page.getByRole("button", { name: /שמור וקבע תור/ }).click();
        const req = await sent;
        await settle(page);
        done("תור חדש מהיומן", info.project.name, ["הוספת תור", "לקוח: נועה שגב", "שירות: קעקוע", "איש צוות: דנה כהן", "שמור וקבע תור"], req,
            (await page.getByRole("dialog").count()) ? "החלון נשאר פתוח" : "החלון נסגר", wall.blocked);
        expect(body(req)).toMatchObject({ client_id: expect.any(String), title: expect.stringContaining("קעקוע") });
        expect(wall.blocked).toEqual([]);
    });

    test("pressing a free time on the calendar opens the choice, no crash", async ({ context, page }, info) => {
        const wall = await prepare(context, "owner"); watch(page, wall);
        await page.goto(`${WEB}/calendar`); await settle(page);
        const col = await page.locator(".fc-timegrid-col[data-date='2026-12-19']").boundingBox();
        const slot = await page.locator(`.fc-timegrid-slot-lane[data-time="12:00:00"]`).boundingBox();
        const x = col!.x + col!.width / 2, y = slot!.y + 4;
        await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 80, { steps: 8 }); await page.mouse.up();
        await page.waitForTimeout(800);
        const opened = await page.getByText("מה תרצה להוסיף?").count();
        done("לחיצה על שעה פנויה ביומן", info.project.name, ["גרירה על שעה פנויה (שבת 12:00)"], null,
            opened ? "נפתח „מה תרצה להוסיף?”" : "לא נפתח חלון", wall.blocked);
        expect(wall.pageErrors).toEqual([]);
        expect(opened).toBe(1);
    });

    test("a sale at the till", async ({ context, page }, info) => {
        const wall = await prepare(context, "owner"); watch(page, wall);
        await page.goto(`${WEB}/pos`); await settle(page);
        await page.getByRole("button", { name: /משחת טיפול/ }).first().click();
        const sent = sends(page, "POST", "/api/pos/checkout");
        await page.getByRole("button", { name: /גבה ₪/ }).first().click();
        const who = page.getByRole("button", { name: /דנה כהן/ });           // "למי לשייך את העסקה?" — a team of four
        if (await who.count()) await who.first().click();
        const req = await sent;
        done("מכירה בקופה", info.project.name, ["מוצר: משחת טיפול", "גבה", "שיוך: דנה כהן"], req, "", wall.blocked);
        expect(body(req)).toMatchObject({ items: [expect.objectContaining({ description: "משחת טיפול" })] });
        expect(wall.blocked).toEqual([]);
    });

    test("the client's payment link: \"שילמתי\"", async ({ context, page }, info) => {
        const wall = await prepare(context, "guest"); watch(page, wall);
        await page.goto(`${WEB}/pay/r/${PAY_REQUEST_ID}`); await settle(page);
        // the request's box — found by what it says, not by its colours (they changed in BizControl 2.0); the innermost framed
        // block that holds the coupon
        const lines = (await page.locator("div.border", { hasText: "DEMO10" }).last().innerText()).replace(/\s+/g, " ");
        const sent = sends(page, "POST", `/api/public/payment-request/${PAY_REQUEST_ID}/confirm`);
        await page.getByRole("button", { name: /שילמתי/ }).first().click();
        const req = await sent;
        done("קישור לתשלום — „שילמתי”", info.project.name, ["פתיחת הקישור", `מוצג: ${lines}`, "שילמתי"], req, "", wall.blocked);
        expect(lines).toContain("DEMO10");
        expect(wall.blocked).toEqual([]);
    });
});

test.describe("phone", () => {
    test.beforeEach(({}, info) => { test.skip(info.project.name !== "mobile", "a phone flow"); });

    async function openPayment(page: Page) {
        await page.goto(`${WEB}/calendar`); await settle(page);
        await page.locator(".fc-col-header-cell[data-date='2026-12-15'] a").first().click();
        await page.waitForTimeout(600);
        await page.locator("ul li button", { hasText: "יעל" }).first().click();
        await page.getByText("חיוב לתשלום").first().click();
        await page.waitForTimeout(800);
    }

    test("a payment link with club points and a coupon", async ({ context, page }, info) => {
        const wall = await prepare(context, "owner"); watch(page, wall);
        await openPayment(page);
        await page.getByText("מימוש נקודות").first().click();
        await page.getByRole("button", { name: "חצי" }).first().click();
        await page.getByPlaceholder("NOA10").fill("DEMO10");
        await page.getByRole("button", { name: "אמת" }).first().click();
        await page.waitForTimeout(500);
        const sent = sends(page, "POST", "/api/payment-requests");
        await page.getByRole("button", { name: /שליחת קישור לתשלום בוואטסאפ/ }).click();
        const req = await sent;
        done("קישור לתשלום עם נקודות וקופון", info.project.name,
            ["יומן ← יום ג׳ ← יעל פרנקו", "חיוב לתשלום", "מימוש נקודות: חצי", "קופון DEMO10", "שליחת קישור בוואטסאפ"], req, "", wall.blocked);
        expect(body(req)).toMatchObject({ appointment_id: first.id, amount_cents: first.remaining_cents, coupon_code: "DEMO10",
            points_redeemed: expect.any(Number) });
        expect(wall.blocked).toEqual([]);
    });

    test("a cash payment on an appointment", async ({ context, page }, info) => {
        const wall = await prepare(context, "owner"); watch(page, wall);
        await openPayment(page);
        const sent = sends(page, "POST", "/api/payments");
        await page.getByRole("button", { name: /אישור תשלום/ }).click();
        const req = await sent;
        done("תשלום במזומן על תור", info.project.name, ["יומן ← יום ג׳ ← יעל פרנקו", "חיוב לתשלום", "אישור תשלום"], req, "", wall.blocked);
        expect(body(req)).toMatchObject({ appointment_id: first.id, method: "cash", amount_cents: first.remaining_cents });
        expect(wall.blocked).toEqual([]);
    });
});
