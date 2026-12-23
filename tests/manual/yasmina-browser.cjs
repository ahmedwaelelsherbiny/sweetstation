// Local landing page: the Yasmina mascot loads, translates, and never overlaps the hero copy.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
(async()=>{const chrome=(await import(process.env.CHROMIUM_MODULE||'file:///tmp/ss-browser/node_modules/@sparticuz/chromium/build/index.js')).default;const browser=await chromium.launch({headless:true,executablePath:await chrome.executablePath(),args:chrome.args});
for(const s of [{name:'desktop',width:1440},{name:'mobile',width:390},{name:'narrow',width:320},{name:'reduced',width:1440,motion:'reduce'}]){
 const context=await browser.newContext({viewport:{width:s.width,height:850},reducedMotion:s.motion||'no-preference'});
 await context.route('https://zpdwiaukwigusvbxojfe.supabase.co/**',r=>r.fulfill({status:503,body:'{}'}));
 await context.route('https://sweetstation.click/**',r=>{const pathname=decodeURIComponent(new URL(r.request().url()).pathname);const f=path.resolve(process.cwd(),pathname.replace(/^\/+/,'')||'index.html');if(!f.startsWith(process.cwd()+'/')||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});return r.fulfill({status:200,contentType:{'.html':'text/html','.css':'text/css','.js':'text/javascript','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'}[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)})});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('https://sweetstation.click/');await page.waitForSelector('.yas');await page.waitForTimeout(1800);
 const img=page.locator('.yas-img');assert.ok(await img.evaluate(e=>e.complete&&e.naturalWidth>0),'mascot image must load');
 assert.equal(await img.evaluate(e=>e.naturalWidth),250,'mascot natural size');
 const box=await page.locator('.yas').boundingBox();assert.ok(box&&box.height>150&&box.width>60,'mascot visible: '+JSON.stringify(box));
 const cta=await page.locator('.lp>a').boundingBox(),h1=await page.locator('.lp h1').boundingBox();
 assert.ok(cta&&h1,'hero copy present');
 const hits=(a,b)=>!(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
 const bubbles={ar:'أهلاً! أنا ياسمينا',en:"Hi! I'm Yasmina"},alts={ar:'ياسمينا',en:'Yasmina'};
 const lang=await page.evaluate(()=>document.documentElement.lang);
 assert.ok(['ar','en'].includes(lang));
 assert.equal((await page.locator('.yas-bub').innerText()).trim(),bubbles[lang],lang+' bubble');
 assert.equal(await img.getAttribute('alt'),alts[lang],lang+' alt');
 if(s.width>=900){assert.ok(!hits(box,h1),'mascot must not overlap the headline');assert.ok(!hits(box,cta),'mascot must not overlap the call to action');assert.ok(box.x>=0&&box.x+box.width<=s.width,'mascot inside the viewport');}
 else{assert.ok(box.y>cta.y+cta.height-1,'mascot sits below the call to action on mobile');}
 const bubble=await page.locator('.yas-bub').boundingBox();assert.ok(bubble&&bubble.x>=0&&bubble.x+bubble.width<=s.width,'bubble fits the viewport');
 if(s.motion==='reduce')assert.equal(await page.locator('.yas').evaluate(e=>getComputedStyle(e).animationName),'none','reduced motion respected');
 await page.click('#lang');await page.waitForFunction(l=>document.documentElement.lang!==l,lang);
 const flipped=await page.evaluate(()=>document.documentElement.lang);
 assert.equal((await page.locator('.yas-bub').innerText()).trim(),bubbles[flipped],flipped+' bubble after toggle');
 assert.equal(await img.getAttribute('alt'),alts[flipped],flipped+' alt after toggle');
 assert.deepEqual(errors,[],s.name+' JavaScript errors');
 assert.ok((await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<=1,s.name+' overflow');
 await page.screenshot({path:'/tmp/yasmina-'+s.name+'.png'});
 console.log('PASS',s.name,lang+'→'+flipped);await context.close();
}
await browser.close()})().catch(e=>{console.error(e);process.exit(1)});
