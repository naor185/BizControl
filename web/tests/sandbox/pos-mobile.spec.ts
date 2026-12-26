import { test, expect, prepare, watch, settle, WEB, RUN_DIR } from "./support";
import { CLIENTS, ARTISTS, PRODUCTS } from "./data.mjs";
import path from "node:path";
for (const width of [360,390,430,768,1024,1280,1440,1920]) test("POS unified checkout " + width, async ({page, context}, info) => {
  test.skip(info.project.name !== "desktop");
  await page.setViewportSize({width, height:width >= 768 ? 900 : 844});
  const wall=await prepare(context,"owner"); watch(page,wall);
  let checkout: any = null;
  await page.route(/\/api\/notifications(?:\?.*)?$/,r=>r.fulfill({json:[]}));
  await page.route(/\/api\/notifications\/unread-count(?:\?.*)?$/,r=>r.fulfill({json:{count:0}}));
  const art = [
    '<rect x="32" y="28" width="56" height="160" rx="12" fill="#dbe5de"/><rect x="34" y="188" width="52" height="24" rx="4" fill="#36433d"/><rect x="43" y="85" width="34" height="55" rx="4" fill="#ffffff"/><path d="M48 99h24M48 108h24M48 117h17" stroke="#586b60" stroke-width="3"/>',
    '<circle cx="60" cy="110" r="36" stroke="#a0a9aa" stroke-width="12" fill="none"/><circle cx="60" cy="74" r="9" fill="#e3e6e7" stroke="#687679" stroke-width="2"/>',
    '<rect x="15" y="72" width="90" height="86" rx="16" fill="#e0cebb"/><path d="M29 99h62M29 109h50" stroke="#ad987f" stroke-width="3"/>',
    '<rect x="35" y="78" width="50" height="140" rx="8" fill="#a8b8bf"/><rect x="45" y="49" width="30" height="29" fill="#334155"/><rect x="42" y="130" width="36" height="50" rx="3" fill="#fff"/>',
    '<rect x="18" y="17" width="84" height="206" rx="20" fill="#bfdde1" stroke="#65848a" stroke-width="4"/><path d="M28 38h64M28 202h64" stroke="#7ca0a6" stroke-width="3"/><circle cx="60" cy="120" r="25" fill="#e9f6f7"/>'
  ];
  const picture=(i:number)=>"data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="240" viewBox="0 0 120 240">'+art[i]+'</svg>');
  await page.route(/\/api\/products\/?\?is_active=true/,async r=>r.fulfill({json:PRODUCTS.map((p,i)=>({...p,image_url:picture(i),barcode:i===4?"0123456789012":null}))}));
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
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
  if(!mobile) {
    await expect(page.locator("[data-pos-desktop]")).toBeVisible();
    const rects=await page.evaluate(()=>["[data-pos-entry]","[data-pos-cart]"].map(sel=>{const r=document.querySelector(sel)!.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom};}));
    for(let i=0;i<rects.length;i++) for(let j=i+1;j<rects.length;j++){
      const a=rects[i],b=rects[j];
      expect(Math.min(a.right,b.right)-Math.max(a.x,b.x)<=1 || Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)<=1).toBeTruthy();
    }
  }
  if(!mobile) await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-empty.png"),animations:"disabled",style:"nextjs-portal { display: none !important; }"});
  const search=page.getByPlaceholder("חפש שם או טלפון...");
  await search.fill(CLIENTS[1].full_name);
  await page.getByRole("button",{name:new RegExp(CLIENTS[1].full_name)}).click();
  const services=page.locator('[data-tour="pos-services"]');
  {
    await expect(services.getByRole("button",{name:"הליקס",exact:true})).toHaveCount(0);
    await services.getByRole("button",{name:"פירסינג",exact:true}).click();
    await expect(services.getByRole("button",{name:"הליקס",exact:true})).toBeVisible();
    await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-categories.png"),animations:"disabled",style:"nextjs-portal { display: none !important; }"});
  }
  await services.getByRole("button",{name:"הליקס",exact:true}).click();
  const pad=page.locator('[data-tour="pos-pad"]');
  for(let i=0;i<3;i++) await pad.getByRole("button",{name:"⌫",exact:true}).click();
  for(const k of ["1","8","5",".","5","1","⌫","0"]) await pad.getByRole("button",{name:k,exact:true}).click();
  await expect(page.locator("[data-pos-amount]")).toContainText("185.50");
  if(mobile){
    const order=await page.evaluate(()=>["[data-pos-client]","[data-pos-description]","[data-tour=pos-pad]","[data-pos-amount]","[data-tour=pos-add]","[data-pos-products-toggle]","[data-pos-cart]"].map(sel=>document.querySelector(sel)!.getBoundingClientRect().top));
    expect(order.every((n,i)=>i===0||n>order[i-1])).toBeTruthy();
    await page.locator('[data-tour="pos-add"]').scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-keypad.png"),animations:"disabled",style:"nextjs-portal { display: none !important; }"});
  }
  if(!mobile) await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-keypad.png"),animations:"disabled",style:"nextjs-portal { display: none !important; }"});
  await page.locator('[data-tour="pos-add"]').click();
  await expect(page.getByText("הליקס",{exact:true}).last()).toBeVisible();
  await expect(page.locator("[data-pos-client]")).toContainText(CLIENTS[1].full_name);
  // The catalog is hidden and occupies no workspace until explicitly opened.
  await expect(page.locator("[data-pos-products]")).toHaveCount(0);
  await page.locator("[data-pos-products-toggle]").click();
  const catalog=page.getByRole("dialog",{name:"מוצרים"});
  await expect(catalog).toBeVisible();
  const searchProduct=catalog.getByRole("searchbox",{name:"חיפוש מוצר או ברקוד"});
  await expect(searchProduct).toBeFocused();
  await searchProduct.fill("משחת");
  await expect(catalog.getByRole("button",{name:/משחת טיפול/})).toBeVisible();
  await expect(catalog.getByRole("button",{name:/כרית קירור/})).toHaveCount(0);
  await searchProduct.fill("not-found");
  await expect(catalog.getByText("לא נמצאו מוצרים")).toBeVisible();
  await searchProduct.fill("");
  await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-catalog.png"),animations:"disabled",style:"nextjs-portal { display: none !important; }"});
  await searchProduct.fill("0123456789012");
  await searchProduct.press("Enter");
  await expect(catalog.getByRole("button",{name:/משחת טיפול/})).toHaveCount(0);
  const product=catalog.getByRole("button",{name:/כרית קירור/});
  await product.scrollIntoViewIfNeeded();
  {
    const img=product.locator("img");
    await expect(img).toBeVisible();
    expect(await img.evaluate(e=>getComputedStyle(e).objectFit)).toBe("contain");
    await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-products.png"),animations:"disabled",style:"nextjs-portal { display: none !important; }"});
  }
  await product.click();
  await expect(catalog).toBeVisible();
  await catalog.getByRole("button",{name:"חזרה לקופה",exact:true}).click();
  await expect(page.locator("[data-pos-products]")).toHaveCount(0);
  await expect(page.locator("[data-pos-products-toggle]")).toBeVisible();
  const row=page.locator("[data-pos-cart]").getByText("כרית קירור",{exact:true}).locator("../..");
  await row.getByRole("button",{name:"+",exact:true}).click();
  await expect(page.locator('[data-tour="pos-checkout"]')).toContainText("235.50");
  await row.getByRole("button",{name:"−",exact:true}).click();
  const charge=page.locator('[data-tour="pos-checkout"]');
  await expect(charge).toContainText("210.50");
  // Existing receipt toggle: disable before a synthetic cash charge.
  const receipt=page.getByTitle("בטל שליחת קבלה");
  await receipt.click();
  await charge.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await page.screenshot({path:path.join(RUN_DIR,"pos-"+width+"-cart.png"),animations:"disabled",style:"nextjs-portal { display: none !important; }"});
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

test("inventory barcode entry and search", async ({page, context}, info) => {
  test.skip(info.project.name !== "desktop");
  await page.setViewportSize({width:1280,height:900});
  const wall=await prepare(context,"owner"); watch(page,wall);
  let catalog=[...PRODUCTS] as any[];
  await page.route(/\/api\/products\/capabilities$/,r=>r.fulfill({json:{barcode:true}}));
  let created:any=null;
  await page.route(/\/api\/products\/?(?:\?.*)?$/, async r=>{
    if(r.request().method()==="GET")return r.fulfill({json:catalog});
    if(r.request().method()==="POST"){
      created=r.request().postDataJSON();
      catalog=[...catalog,{...created,id:"demo-barcode-new",is_active:true,created_at:"2026-12-18T10:00:00Z"}];
      return r.fulfill({status:201,json:catalog[catalog.length-1]});
    }
    return r.abort();
  });
  await page.goto(WEB+"/products",{waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:/הוספת מוצר חדש/}).click({timeout:90000});
  const form=page.locator("form").filter({has:page.locator("#inventory-barcode")});
  await expect(form).toBeVisible();
  await form.getByPlaceholder("למשל: קנואה, בוסם ארמף...").fill("מוצר ברקוד דמו");
  await form.locator("#inventory-barcode").fill("00012345678");
  await form.locator("#inventory-barcode").press("Enter");
  expect(created).toBeNull();
  await form.locator('input[type="number"]').first().fill("25");
  await page.screenshot({path:path.join(RUN_DIR,"product-barcode-form.png"),animations:"disabled",style:"nextjs-portal { display: none !important; }"});
  await form.getByRole("button",{name:"הוסף לקטלוג",exact:true}).click();
  await expect.poll(()=>created?.barcode).toBe("00012345678");
  await page.getByPlaceholder("חפש מוצר, קטגוריה או ברקוד...").fill("00012345678");
  await expect(page.getByText("מוצר ברקוד דמו",{exact:true})).toBeVisible();
  await expect(page.getByText("משחת טיפול",{exact:true})).toHaveCount(0);
  expect(wall.blocked).toEqual([]); expect(wall.pageErrors).toEqual([]);
});

test("catalog name search remains compatible with older API", async ({page,context},info)=>{
  test.skip(info.project.name!=="desktop");
  await page.setViewportSize({width:1440,height:900});
  const wall=await prepare(context,"owner"); watch(page,wall);
  await page.route(/\/api\/products\/?\?is_active=true/,r=>r.fulfill({json:PRODUCTS}));
  await page.goto(WEB+"/pos",{waitUntil:"domcontentloaded"});
  await expect(page.locator("[data-pos-products-toggle]")).toBeVisible({timeout:90000});
  await page.locator("[data-pos-products-toggle]").click();
  const dialog=page.getByRole("dialog",{name:"מוצרים"});
  await expect(dialog.getByRole("searchbox",{name:"חיפוש מוצר",exact:true})).toBeVisible();
  await expect(dialog.getByRole("searchbox",{name:"חיפוש מוצר או ברקוד",exact:true})).toHaveCount(0);
  await dialog.getByRole("searchbox",{name:"חיפוש מוצר",exact:true}).fill("משחת");
  await expect(dialog.getByRole("button",{name:/משחת טיפול/})).toBeVisible();
  await expect(dialog.getByRole("button",{name:/כרית קירור/})).toHaveCount(0);
  await dialog.getByRole("button",{name:/משחת טיפול/}).click();
  await dialog.getByRole("button",{name:"חזרה לקופה",exact:true}).click();
  await expect(page.locator('[data-tour="pos-checkout"]')).toContainText("45.00");
  expect(wall.blocked).toEqual([]); expect(wall.pageErrors).toEqual([]);
});

test("inventory prevents barcode entry before backend supports it", async ({page,context},info)=>{
  test.skip(info.project.name!=="desktop");
  await page.setViewportSize({width:1280,height:900});
  const wall=await prepare(context,"owner"); watch(page,wall);
  await page.route(/\/api\/products\/capabilities$/,r=>r.fulfill({status:422,json:{detail:"old API"}}));
  await page.route(/\/api\/products\/?(?:\?.*)?$/,r=>r.fulfill({json:PRODUCTS}));
  await page.goto(WEB+"/products",{waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:/הוספת מוצר חדש/}).click({timeout:90000});
  await expect(page.locator("form").getByPlaceholder("למשל: קנואה, בוסם ארמף...")).toBeVisible();
  await expect(page.locator("#inventory-barcode")).toHaveCount(0);
  expect(wall.blocked).toEqual([]); expect(wall.pageErrors).toEqual([]);
});
