import { test, expect, prepare, watch, settle, WEB, RUN_DIR } from "./support";
import { TASKS } from "./data.mjs";
import path from "node:path";
for(const width of [390,430,1440]) test("timed task retains duration "+width, async({page, context},info)=>{
 test.skip(info.project.name !== "desktop");
 await page.setViewportSize({width,height:width>=768?900:844});
 const wall=await prepare(context,"owner");watch(page,wall);
 const sample={...TASKS[1],id:"dot-course-task",title:"קורס בדיקה",date:"2026-12-18",start_time:"10:00",end_time:"14:00",kind:"task",color:"#fb923c",done:false};
 const short={...sample,id:"dot-short-task",title:"בדיקה",start_time:"14:00",end_time:"14:15"};
 let done=false;
 await page.route(/\/api\/tasks(\?|\/dot-course-task)/,async r=>{
 const u=r.request().url();
 if(r.request().method()==="GET"&&u.includes("?"))return r.fulfill({json:[...TASKS,{...sample,done},short]});
 if(r.request().method()==="GET")return r.fulfill({json:{...sample,done}});
 if(r.request().method()==="POST"&&u.endsWith("/done")){done=true;return r.fulfill({status:204});}
 return r.abort();
 });
 await page.goto(WEB+"/calendar",{waitUntil:"domcontentloaded"});
 const card=page.locator(".fc-timegrid-event.bc-task").filter({hasText:"קורס"});
 await expect(card).toBeVisible({timeout:90000});await settle(page);
 const dims=()=>card.evaluate(el=>{const nodes=[el.parentElement,el,el.querySelector(".fc-event-main"),el.querySelector(".fc-event-main > div"),el.querySelector(".fc-event-main > div > div")];return nodes.map(e=>{if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {class:e.className,top:r.top,height:r.height,minHeight:s.minHeight,bottom:s.bottom};});});
 const step=(await page.locator(".fc-timegrid-slot[data-time='10:30:00']").first().boundingBox())!.y-(await page.locator(".fc-timegrid-slot[data-time='10:00:00']").first().boundingBox())!.y;
 const assertDuration = async () => {
   const d=await dims();
   expect(Math.abs(d[0]!.height-8*step)).toBeLessThan(4);
   expect(Math.abs(d[3]!.height-d[0]!.height)).toBeLessThan(4);
   const brief=page.locator(".fc-timegrid-event.bc-task").filter({hasText:"בדיקה"}).filter({hasNotText:"קורס"});
   await expect(brief).toBeVisible();
   const shortHeight=await brief.evaluate(e=>({h:e.parentElement!.getBoundingClientRect().height,card:e.querySelector(".fc-event-main > div")!.getBoundingClientRect().height}));
   expect(Math.abs(shortHeight.h-step/2)).toBeLessThan(4);
   expect(Math.abs(shortHeight.card-shortHeight.h)).toBeLessThan(4);
 };
 await assertDuration();
 await page.locator(".fc-timegrid-slot[data-time='09:00:00']").first().evaluate(el=>el.scrollIntoView({block:"start"}));await page.waitForTimeout(250);
 await page.screenshot({path:path.join(RUN_DIR,"task-"+width+"-before-done.png"),animations:"disabled"});
 await card.click();
 const button=page.getByRole("button",{name:"בוצע",exact:true});
 await expect(button).toBeVisible();await button.click();
 await expect(card).toHaveClass(/opacity-55/);await settle(page);
 await assertDuration();
 await page.screenshot({path:path.join(RUN_DIR,"task-"+width+"-done.png"),animations:"disabled"});
 expect(wall.blocked).toEqual([]);expect(wall.pageErrors).toEqual([]);
});