// All responses here are mocked; this test never writes to the real database.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
(async()=>{const chrome=(await import(process.env.CHROMIUM_MODULE||'file:///tmp/ss-browser/node_modules/@sparticuz/chromium/build/index.js')).default;const browser=await chromium.launch({headless:true,executablePath:await chrome.executablePath(),args:chrome.args});const ctx=await browser.newContext({viewport:{width:390,height:850},timezoneId:'Africa/Cairo'});
await ctx.addInitScript(()=>sessionStorage.setItem('sweetstation_admin_session_v1',JSON.stringify({access:'staff',refresh:'refresh',expires:Date.now()+3600000,last:Date.now()})));
const menu=Array.from({length:11},(_,i)=>({item_index:i,name_ar:'صنف '+i,name_en:'Item '+i,description_ar:null,description_en:null,price:100+i,available:true,image_path:null,revision:1,price_confirmed:true,category:['تيراميسو','تشيز كيك','كوكيز'][i%3]}));
let inserted=null;
await ctx.route('https://zpdwiaukwigusvbxojfe.supabase.co/**',async r=>{const name=new URL(r.request().url()).pathname.split('/').pop(),args=r.request().postDataJSON()||{};let value=true;if(name==='ss_staff_menu')value=menu;else if(name==='ss_insert_menu'){inserted=args;value={item_index:11,revision:1}}return r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(value)})});
await ctx.route('https://sweetstation.click/**',r=>{const f=path.resolve(process.cwd(),decodeURIComponent(new URL(r.request().url()).pathname).replace(/^\/+/,'')||'index.html');if(!f.startsWith(process.cwd()+'/')||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});return r.fulfill({status:200,contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)})});
const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push('console:'+m.text())});
await p.goto('https://sweetstation.click/menu-admin.html');
try{await p.waitForFunction(()=>!document.getElementById('dashboard').hidden,null,{timeout:8000})}catch(e){console.error('STATE',await p.evaluate(()=>({msg:document.getElementById('message').textContent,loginHidden:document.getElementById('login').hidden,loading:document.getElementById('session-loading')&&document.getElementById('session-loading').hidden,html:document.getElementById('login').textContent.slice(0,120)})),'ERRORS',errors);throw e}
assert.equal((await p.locator('#products .row, #products > *').count())>0,true,'products rendered');
// The add panel offers the live categories as suggestions.
await p.click('#add-product summary');
const options=await p.locator('#category-options option').evaluateAll(os=>os.map(o=>o.value));
assert.ok(options.includes('تيراميسو')&&options.includes('كوكيز'),'datalist filled from categories');
// Submitting the form posts the product with its category.
await p.fill('#add-name-ar','كيك شوكولاتة');await p.fill('#add-name-en','Chocolate Cake');
await p.fill('#add-price','450');await p.fill('#add-category','كيك شوكولاتة');
await p.click('#add-save');
try{await p.waitForFunction(()=>/Product added|تمت إضافة المنتج/.test(document.getElementById('message').textContent),null,{timeout:8000})}catch(e){console.error('SUBMIT STATE',await p.evaluate(()=>({addMsg:document.getElementById('add-message').textContent,msg:document.getElementById('message').textContent,saveDisabled:document.getElementById('add-save').disabled})),'INSERTED',inserted,'ERRORS',errors);throw e}
assert.ok(inserted,'ss_insert_menu was called');
assert.equal(inserted.p_name_ar,'كيك شوكولاتة');assert.equal(inserted.p_name_en,'Chocolate Cake');
assert.equal(inserted.p_price,450);assert.equal(inserted.p_category,'كيك شوكولاتة');
assert.equal(inserted.p_available,true);
assert.deepEqual(errors,[]);
assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
// Storefront: the appended staff product appears with its own category chip.
const rows=menu.slice();
rows.push({item_index:11,name_ar:'كيك شوكولاتة',name_en:'Chocolate Cake',description_ar:'وصف',description_en:'desc',price:450,available:true,image_path:null,price_confirmed:true,category:'كيك شوكولاتة'});
await ctx.unroute('https://zpdwiaukwigusvbxojfe.supabase.co/**');
await ctx.route('https://zpdwiaukwigusvbxojfe.supabase.co/**',r=>{const name=new URL(r.request().url()).pathname.split('/').pop();const value=name==='ss_public_menu'?rows:true;return r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(value)})});
const sp=await ctx.newPage(),serrors=[];sp.on('pageerror',e=>serrors.push(e.message));
await sp.goto('https://sweetstation.click/index.html');
await sp.waitForSelector('div.mc[data-p="11"]',{timeout:10000});
assert.equal(await sp.locator('aside button').count(),5,'one chip per live category plus All');
assert.ok((await sp.locator('aside button').allTextContents()).some(t=>/Chocolate Cake|كيك شوكولاتة/.test(t)),'new category chip');
assert.equal(await sp.locator('[data-cat="كيك شوكولاتة"]').count(),1,'chip carries the raw category');
// Filtering by the new category shows only the new product.
await sp.locator('[data-cat="كيك شوكولاتة"]').click();
await sp.waitForFunction(()=>document.querySelectorAll('div.mc').length===1&&document.querySelector('div.mc').dataset.p==='11',null,{timeout:5000});
assert.deepEqual(serrors,[]);
assert.ok(await sp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
console.log('PASS menu add product in browser');
await browser.close()})().catch(e=>{console.error(e);process.exit(1)});
