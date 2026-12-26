import { test, expect, prepare, watch, settle, WEB, RUN_DIR } from "./support";
import { CLIENTS, ARTISTS, PRODUCTS } from "./data.mjs";
import path from "node:path";
for (const width of [360,390,430,1440]) test("POS unified checkout " + width, async ({page, context}, info) => {
  test.skip(info.project.name !== "desktop");
  await page.setViewportSize({width, height:width >= 768 ? 900 : 844});
  const wall=await prepare(context,"owner"); watch(page,wall);
  let checkout: any = null;
  await page.route(/\/api\/notifications(?:\?.*)?$/,r=>r.fulfill({json:[]}));
  await page.route(/\/api\/notifications\/unread-count(?:\?.*)?$/,r=>r.fulfill({json:{count:0}}));
  const picture="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="240"><rect width="120" height="240" fill="#e5e7eb"/><circle cx="60" cy="40" r="32" fill="#334155"/><circle cx="60" cy="200" r="32" fill="#334155"/></svg>');
  await page.route(/\/api\/products\/?\?is_active=true/,async r=>r.fulfill({json:PRODUCTS.map((p,i)=>({...p,image_url:i===4?picture:null}))}));
  await page.route(/\/api\/pos\/checkout$/,async r=>{
    expect(r.request().method()).toBe("POST");
    checkout=r.request().postDataJSON();
    return r.fulfill({json:{id:"local-test",client_name:CLIENTS[1].full_name,total_cents:21050,discount_cents:0,method:"cash",items:checkout.items.map((i:any)=>({...i,total_price_cents:i.unit_price_cents*i.quantity})),points_earned:0,created_at:"2026-12-18T10:00:00Z"}});
  });
  await page.goto(WEB+"/pos",{waitUntil:"domcontentloaded"});
  const mobile=width<768;
  if(mobile) await expect(page.locator("[data-pos-mobile]")).toBeVisible({timeout:90000});
  await expect(page.locator("[data-pos-client]")).toBeVisible({timeout:90000});
  await settle(page);
  if(!mobile) await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-empty.png"),animations:"disabled",stylePath:path.join(process.cwd(),"tests/sandbox/screenshot.css")});
  const search=page.getByPlaceholder("חפש שם או טלפון...");
  await search.fill(CLIENTS[1].full_name);
  await page.getByRole("button",{name:new RegExp(CLIENTS[1].full_name)}).click();
  const services=page.locator('[data-tour="pos-services"]');
  if(mobile){
    await expect(services.getByRole("button",{name:"הליקס",exact:true})).toHaveCount(0);
    await services.getByRole("button",{name:"פירסינג",exact:true}).click();
    await expect(services.getByRole("button",{name:"הליקס",exact:true})).toBeVisible();
    await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-categories.png"),animations:"disabled",stylePath:path.join(process.cwd(),"tests/sandbox/screenshot.css")});
  }
  await services.getByRole("button",{name:"הליקס",exact:true}).click();
  const pad=page.locator('[data-tour="pos-pad"]');
  for(let i=0;i<3;i++) await pad.getByRole("button",{name:"⌫",exact:true}).click();
  for(const k of ["1","8","5",".","5","1","⌫","0"]) await pad.getByRole("button",{name:k,exact:true}).click();
  await expect(page.locator("[data-pos-amount]")).toContainText("185.50");
  if(mobile){
    const order=await page.evaluate(()=>["[data-pos-client]","[data-pos-description]","[data-tour=pos-pad]","[data-pos-amount]","[data-tour=pos-add]","[data-pos-cart]","[data-pos-products]"].map(sel=>document.querySelector(sel)!.getBoundingClientRect().top));
    expect(order.every((n,i)=>i===0||n>order[i-1])).toBeTruthy();
    await page.locator('[data-tour="pos-add"]').scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-keypad.png"),animations:"disabled",stylePath:path.join(process.cwd(),"tests/sandbox/screenshot.css")});
  }
  await page.locator('[data-tour="pos-add"]').click();
  await expect(page.getByText("הליקס",{exact:true}).last()).toBeVisible();
  if(mobile) await expect(page.locator("[data-pos-client]")).toContainText(CLIENTS[1].full_name);
  const product=page.getByRole("button",{name:/כרית קירור/});
  await product.scrollIntoViewIfNeeded();
  if(mobile){
    const img=product.locator("img");
    await expect(img).toBeVisible();
    expect(await img.evaluate(e=>getComputedStyle(e).objectFit)).toBe("contain");
    await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-products.png"),animations:"disabled",stylePath:path.join(process.cwd(),"tests/sandbox/screenshot.css")});
  }
  await product.click();
  const charge=page.locator('[data-tour="pos-checkout"]');
  await expect(charge).toContainText("210.50");
  // Existing receipt toggle: disable before a synthetic cash charge.
  const receipt=page.getByTitle("בטל שליחת קבלה");
  await receipt.click();
  await charge.scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-cart.png"),animations:"disabled",stylePath:path.join(process.cwd(),"tests/sandbox/screenshot.css")});
  await charge.click();
  expect(checkout).toBeNull();
  const dialog=page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button",{name:ARTISTS[2].display_name,exact:true}).click();
  await expect.poll(()=>checkout).not.toBeNull();
  expect(checkout.client_id).toBe(CLIENTS[1].id);
  expect(checkout.performer_id).toBe(ARTISTS[2].id);
  expect(checkout.items.map((i:any)=>i.unit_price_cents)).toEqual([18550,2500]);
  expect(checkout.method).toBe("cash");
  expect(checkout.send_receipt).toBe(false);
  expect(checkout.idempotency_key).toBeTruthy();
  expect(wall.blocked).toEqual([]); expect(wall.pageErrors).toEqual([]);
});
