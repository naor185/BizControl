import { test, expect, prepare, watch, settle, WEB, RUN_DIR } from "./support";
import { APPOINTMENTS, TASKS } from "./data.mjs";
import path from "node:path";

const extra = [
 { ...APPOINTMENTS[9], id: "dot-demo-1", client_name: "נועה דמו", starts_at: "2026-12-14T10:00:00+02:00", ends_at: "2026-12-14T14:00:00+02:00" },
 { ...APPOINTMENTS[10], id: "dot-demo-2", client_name: "דניאל דמו", starts_at: "2026-12-14T11:00:00+02:00", ends_at: "2026-12-14T12:30:00+02:00" },
 { ...APPOINTMENTS[11], id: "dot-demo-3", client_name: "מיה דמו", starts_at: "2026-12-14T11:30:00+02:00", ends_at: "2026-12-14T13:00:00+02:00" },
];
const extraTasks = Array.from({length: 3}, (_,i) => ({...TASKS[0], id: "dot-task-"+i, date:"2026-12-19", title:["נוכחות צוות","תזכורת בוקר","ניקיון סטודיו"][i], recurrence_type:"none", is_recurring:false}));
for (const [width,height] of [[390,844],[430,932],[1440,900]]) {
 test("calendar mobile refinement "+width, async ({page,context}, info) => {
  test.skip(info.project.name !== "desktop");
  await page.setViewportSize({width,height});
  const wall=await prepare(context,"owner");watch(page,wall);
  await page.route(/\/api\/appointments\?/, async r => {
   if (r.request().method() !== "GET") return r.abort();
   await r.fulfill({json:[...APPOINTMENTS,...extra]});
  });
  await page.route(/\/api\/tasks\?/, async r => {
   if (r.request().method() !== "GET") return r.abort();
   await r.fulfill({json:[...TASKS,...extraTasks]});
  });
  await page.goto(WEB+"/calendar",{waitUntil:"domcontentloaded"});
  await expect(page.locator(".fc-timegrid-event").first()).toBeVisible({timeout:90000});
  await settle(page);
  await page.locator(".fc-timegrid-slot[data-time='09:00:00']").first().evaluate(el=>el.scrollIntoView({block:"start"}));
  await page.waitForTimeout(500);
  await page.screenshot({path:path.join(RUN_DIR,"calendar-"+width+".png"),animations:"disabled"});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  expect(await page.locator(".fc").getAttribute("class")).toContain("fc-direction-rtl");
  if(process.env.DOT_BASELINE!=="1" && width<768){
   const stack=page.locator("[data-stacked-appointments]").filter({has:page.locator("[data-stacked-appointment='dot-demo-1']")});
   await expect(stack).toBeVisible();
   const cards=stack.locator("button[data-stacked-appointment]");
   await expect(cards).toHaveCount(3);
   const rects=await cards.evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,bg:getComputedStyle(e).backgroundColor}}));
   for(let i=0;i<rects.length;i++){
    expect(rects[i].width).toBeGreaterThan(30);
    expect(rects[i].height).toBeGreaterThanOrEqual(43);
    if(i) { expect(rects[i].y).toBeGreaterThanOrEqual(rects[i-1].bottom-1); expect(Math.abs(rects[i].x-rects[0].x)).toBeLessThan(2); }
   }
   await expect(page.locator("[data-overlap-picker]")).toHaveCount(0);
   for (const id of ["dot-demo-1","dot-demo-2","dot-demo-3"]){
    const card=stack.locator("[data-stacked-appointment='"+id+"']");
    await expect(card).toBeVisible();
    const label=await card.getAttribute("aria-label");
    await card.click();
    // Read the expected full client name from the fixture's accessible label.
    await expect(page.getByRole("heading",{name:(label||"").split(" · ")[0],exact:true})).toBeVisible();
    await page.keyboard.press("Escape");
   }
   const more=page.locator(".fc-daygrid-more-link").first();
   await expect(more).toBeVisible();await more.click();
   await expect(page.locator(".fc-popover")).toBeVisible();
   await page.keyboard.press("Escape");
  }
  if(width>=768) expect(await page.locator("[data-stacked-appointments]").count()).toBe(0);
  expect(wall.blocked).toEqual([]);expect(wall.pageErrors).toEqual([]);
 });
}