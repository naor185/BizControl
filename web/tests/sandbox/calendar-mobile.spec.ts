import { test, expect, prepare, watch, settle, WEB, RUN_DIR } from "./support";
import { APPOINTMENTS, TASKS } from "./data.mjs";
import path from "node:path";

const extra = [
 { ...APPOINTMENTS[9], id: "dot-demo-1", client_name: "נועה דמו", starts_at: "2026-12-14T10:00:00+02:00", ends_at: "2026-12-14T14:00:00+02:00" },
 { ...APPOINTMENTS[10], id: "dot-demo-2", client_name: "דניאל דמו", starts_at: "2026-12-14T11:00:00+02:00", ends_at: "2026-12-14T12:30:00+02:00" },
 { ...APPOINTMENTS[11], id: "dot-demo-3", client_name: "מיה דמו", starts_at: "2026-12-14T11:30:00+02:00", ends_at: "2026-12-14T13:00:00+02:00" },
];
const sameStart = [
 {...extra[0],id:"dot-same-1",client_name:"דן",starts_at:"2026-12-18T10:00:00+02:00",ends_at:"2026-12-18T12:00:00+02:00"},
 {...extra[1],id:"dot-same-2",client_name:"רון",starts_at:"2026-12-18T10:00:00+02:00",ends_at:"2026-12-18T11:30:00+02:00"},
];
const extraTasks = Array.from({length: 3}, (_,i) => ({...TASKS[0], id: "dot-task-"+i, date:"2026-12-19", title:["נוכחות צוות","תזכורת בוקר","ניקיון סטודיו"][i], recurrence_type:"none", is_recurring:false}));
for (const [width,height] of [[390,844],[430,932],[1440,900]]) {
 test("calendar mobile refinement "+width, async ({page,context}, info) => {
  test.skip(info.project.name !== "desktop");
  await page.setViewportSize({width,height});
  const wall=await prepare(context,"owner");watch(page,wall);
  await page.route(/\/api\/appointments\?/, async r => {
   if (r.request().method() !== "GET") return r.abort();
   await r.fulfill({json:[...APPOINTMENTS,...extra,...sameStart]});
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
   const located=(id:string)=>page.locator("[data-layered-appointment='"+id+"']");
   for(const event of [...extra,...sameStart]) await expect(located(event.id)).toBeVisible();
   const [first,second,third,one,two]=await Promise.all([...extra,...sameStart].map(e=>located(e.id).locator("xpath=ancestor::a[contains(@class,'fc-timegrid-event')]").boundingBox()));
   const step=(await page.locator(".fc-timegrid-slot[data-time='10:30:00']").first().boundingBox())!.y-(await page.locator(".fc-timegrid-slot[data-time='10:00:00']").first().boundingBox())!.y;
   expect(Math.abs(second!.y-first!.y-2*step)).toBeLessThan(3);
   expect(Math.abs(third!.y-second!.y-step)).toBeLessThan(3);
   expect(Math.abs(first!.height-8*step)).toBeLessThan(4);
   expect(Math.abs(second!.height-3*step)).toBeLessThan(4);
   expect(second!.width).toBeGreaterThan(first!.width*.65);
   expect(Math.abs(second!.x-first!.x)>1 || Math.abs(second!.width-first!.width)>1).toBeTruthy();
   expect(Math.abs(one!.y-two!.y)).toBeLessThan(2);
   expect(Math.abs(one!.height-4*step)).toBeLessThan(4);
   expect(Math.abs(two!.height-3*step)).toBeLessThan(4);
   expect(Math.abs(one!.x-two!.x)).toBeGreaterThan(one!.width*.8);
   expect(Math.abs(one!.width-two!.width)).toBeLessThan(3);
   await expect(page.locator("[data-overlap-picker],[data-stacked-appointments]")).toHaveCount(0);
   for (const e of [...extra,...sameStart]) {
    await located(e.id).click({position:{x:5,y:5}});
    await expect(page.getByRole("heading",{name:e.client_name,exact:true})).toBeVisible();
    await page.keyboard.press("Escape");
   }
   const more=page.locator(".fc-daygrid-more-link").first();
   await expect(more).toBeVisible();await more.click();
   await expect(page.locator(".fc-popover")).toBeVisible();
   await page.keyboard.press("Escape");
  }
  if(width>=768) expect(await page.locator("[data-layered-appointment]").count()).toBe(0);
  expect(wall.blocked).toEqual([]);expect(wall.pageErrors).toEqual([]);
 });
}