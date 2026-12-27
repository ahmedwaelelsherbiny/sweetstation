// Browser smoke test with mocked Supabase responses; no real orders are written.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');

(async()=>{
  const chrome=(await import(process.env.CHROMIUM_MODULE||'file:///tmp/ss-browser/node_modules/@sparticuz/chromium/build/index.js')).default;
  const browser=await chromium.launch({headless:true,executablePath:await chrome.executablePath(),args:chrome.args});
  const context=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Africa/Cairo'});
  const requests=[],errors=[];
  const menu=Array.from({length:11},(_,i)=>({item_index:i,name_ar:'صنف '+i,name_en:'Item '+i,description_ar:'وصف',description_en:'Description',price:100+i,available:true,image_path:null,price_confirmed:true,category:'تيراميسو'}));
  const row={id:'11111111-1111-4111-8111-111111111111',order_number:100001,version:1,created_at:'2026-12-20T09:00:00Z',customer_name:'Test',phone:'01000000000',fulfillment:'استلام',address:'',items:[{index:0,name:'Cake',quantity:1,price:100}],subtotal:100,delivery_fee:0,total:100,payment_method:'كاش',payment_status:'غير مدفوع',order_status:'جديد',notes:'',delivery_date:'2026-12-21',delivery_time:'18:30:00'};
  await context.route('https://zpdwiaukwigusvbxojfe.supabase.co/**',async route=>{
    const name=new URL(route.request().url()).pathname.split('/').pop(),args=route.request().postDataJSON()||{};
    let value=true;
    if(name==='ss_public_menu')value=menu;
    else if(name==='ss_create_order'){requests.push(args);value={id:args.p_request_id,order_number:100123,total:100}}
    else if(name==='ss_is_staff')value=true;
    else if(name==='ss_list_orders')value=[row];
    else if(name==='ss_track_order')value={status:'جديد',created_at:row.created_at,order_number:row.order_number,delivery_date:row.delivery_date,delivery_time:row.delivery_time};
    return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(value)});
  });
  await context.route('https://sweetstation.click/**',route=>{
    const file=path.resolve(process.cwd(),decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/+/, '')||'index.html');
    if(!file.startsWith(process.cwd()+'/')||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
    const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
    return route.fulfill({status:200,contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  await context.addInitScript(()=>sessionStorage.setItem('sweetstation_admin_session_v1',JSON.stringify({access:'staff',refresh:'refresh',expires:Date.now()+3600000,last:Date.now()})));
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));

  await page.goto('https://sweetstation.click/');
  await page.waitForFunction(()=>typeof catalogReady!=='undefined'&&catalogReady===true);
  await page.evaluate(()=>{Q[0]=1;cart()});
  await page.click('#open2');
  await page.click('#go');
  await page.fill('#nm','Test Customer');
  await page.fill('#ph','01000000000');
  await page.check('input[name="way"][value="استلام"]');
  await page.fill('#dt','2099-01-02');
  assert.equal(await page.locator('#time').evaluate(field=>field.tagName),'SELECT');
  assert.equal(await page.locator('#time option').count(),26);
  assert.equal(await page.inputValue('#time'),'');
  await page.click('#send');
  await page.waitForFunction(()=>/بين 12:00|between 12:00/.test(document.querySelector('#st').textContent));
  assert.equal(requests.length,0);
  await page.selectOption('#time','18:30');
  assert.equal(await page.inputValue('#time'),'18:30');
  assert.match(await page.locator('#time option:checked').innerText(),/06:30 PM/);
  await page.evaluate(()=>document.querySelector('#lang').click());
  await page.waitForFunction(()=>document.documentElement.lang==='ar'&&document.querySelector('#time').selectedOptions[0]?.textContent.includes('٠٦:٣٠'));
  assert.equal(await page.inputValue('#time'),'18:30');
  assert.match(await page.locator('#time option:checked').innerText(),/٠٦:٣٠\s*م/);
  assert.match(await page.locator('#schedule-hint').innerText(),/٠٦:٣٠\s*م/);
  assert.match(await page.locator('#d').innerText(),/٠٦:٣٠\s*م/);
  await page.evaluate(()=>document.querySelector('#lang').click());
  await page.waitForFunction(()=>document.documentElement.lang==='en'&&document.querySelector('#time').selectedOptions[0]?.textContent.includes('06:30 PM'));
  assert.equal(await page.inputValue('#time'),'18:30');
  await page.selectOption('#time','24:00');
  assert.match(await page.locator('#time option:checked').innerText(),/12:00 AM/);
  await page.selectOption('#time','18:30');
  await page.click('#send');
  await page.waitForFunction(()=>/تم تسجيل طلبك بنجاح|Your order was placed successfully/.test(document.querySelector('#st').textContent));
  assert.equal(requests.length,1);
  assert.equal(requests[0].p_payload.deliveryDate,'2099-01-02');
  assert.equal(requests[0].p_payload.deliveryTime,'18:30');

  await page.goto('https://sweetstation.click/track.html#'+row.id);
  await page.waitForFunction(()=>document.querySelector('#delivery-schedule').textContent.includes('2026-12-21'));
  assert.match(await page.locator('#delivery-schedule').innerText(),/06:30 PM/);
  await page.click('#tracking-language');
  await page.waitForFunction(()=>document.documentElement.lang==='ar'&&/٠٦:٣٠\s*م/.test(document.querySelector('#delivery-schedule').textContent));
  assert.doesNotMatch(await page.locator('#delivery-schedule').innerText(),/PM/);
  await page.click('#tracking-language');
  await page.waitForFunction(()=>document.documentElement.lang==='en'&&/06:30 PM/.test(document.querySelector('#delivery-schedule').textContent));

  await page.goto('https://sweetstation.click/kitchen.html');
  await page.waitForSelector('#orders .card');
  assert.match(await page.locator('#orders').innerText(),/2026-12-21/);
  assert.match(await page.locator('#orders').innerText(),/06:30 PM/);
  await page.goto('https://sweetstation.click/sales.html');
  await page.waitForSelector('.order-schedule');
  assert.match(await page.locator('.order-schedule').innerText(),/06:30 PM/);
  await page.click('#admin-language');
  await page.waitForFunction(()=>document.documentElement.lang==='ar'&&/٠٦:٣٠\s*م/.test(document.querySelector('.order-schedule')?.textContent||''));
  assert.doesNotMatch(await page.locator('.order-schedule').innerText(),/PM/);
  assert.deepEqual(errors,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('order schedule browser: ALL ASSERTIONS PASSED');
  await browser.close();
})().catch(error=>{console.error(error);process.exit(1)});
