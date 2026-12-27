const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const tick=()=>new Promise(r=>setImmediate(r));
function setup(data){let calls=0,redraws=0;const status={textContent:''},events={},P=Array.from({length:11},(_,i)=>({n:'قديم '+i,b:'قديم '+i,d:'وصف '+i,p:100,i:'assets/'+i+'.webp'})),Q=Array(11).fill(0),E=[],asideButtons=[];
 const aside={querySelectorAll:()=>asideButtons.slice(),append:b=>asideButtons.push(b)};
 const document={hidden:false,getElementById:()=>status,addEventListener:(k,f)=>events[k]=f,querySelector:s=>s==='aside'?aside:null,createElement:()=>{const el={dataset:{},textContent:'',onclick:null,remove(){const i=asideButtons.indexOf(el);if(i>=0)asideButtons.splice(i,1)}};return el}};
 const ctx={window:{},P,Q,E,catalogReady:false,pv:{hidden:true},cat:'الكل',CATS:['الكل'],SweetBackend:{config:()=>({base:'https://example.supabase.co'}),call:async()=>{calls++;if(data.error)throw Error('offline');return data.rows}},document,draw(){redraws++},cart(){},route(){},apply(){},Set,Number,String,Array};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('menu-live.js','utf8'),ctx);return{ctx,P,Q,status,events,data,asideButtons,calls:()=>calls,redraws:()=>redraws}}
function rows(){return Array.from({length:11},(_,i)=>({item_index:i,name_ar:'صنف '+i,name_en:'Item '+i,description_ar:'وصف '+i,description_en:'Description '+i,price:100+i,available:i!==5,image_path:null,price_confirmed:i!==5}))}
test('live menu supplies prices and stock without exposing an unconfirmed price as orderable',async()=>{const d={rows:rows()},h=setup(d);await tick();assert.equal(h.ctx.catalogReady,true);assert.equal(h.P[0].available,true);assert.equal(h.P[5].available,false);assert.equal(h.P[5].price_confirmed,false);assert.equal(h.P[1].p,101);assert.equal(h.P[1].n,'صنف 1');assert.ok(h.ctx.E.some(([a,b])=>a==='صنف 1'&&b==='Item 1'));assert.ok(h.redraws())});
test('failed or malformed menu closes ordering rather than trusting stale data',async()=>{let h=setup({error:true});await tick();assert.equal(h.ctx.catalogReady,false);assert.match(h.status.textContent,/تعذر تحميل/);const data=rows();data[1].image_path='../../evil.svg';h=setup({rows:data});await tick();assert.equal(h.ctx.catalogReady,false)});
test('refresh removes unavailable cart items and informs the customer',async()=>{const data={rows:rows()},h=setup(data);await tick();h.Q[0]=2;data.rows[0].available=false;data.rows[1].price=200;h.events.visibilitychange();await tick();assert.equal(h.Q[0],0);assert.equal(h.P[0].available,false);assert.equal(h.P[1].p,200);assert.match(h.status.textContent,/راجع السلة/) });
test('menu changes are escaped before insertion into HTML templates',()=>{const html=fs.readFileSync('index.html','utf8');assert.match(html,/escapeMenu\(P\[i\]\.b\)/);assert.match(html,/escapeMenu\(p\.n\)/);assert.match(html,/if\(!catalogReady\)/)});

test('staff-added products append with their category and join the live filter',async()=>{
 const extra={item_index:11,name_ar:'كيك شوكولاتة',name_en:'Chocolate Cake',description_ar:null,description_en:null,price:450,available:true,image_path:null,price_confirmed:true,category:'كيك شوكولاتة'};
 const d={rows:[...rows(),extra]},h=setup(d);await tick();
 assert.equal(h.ctx.catalogReady,true);
 assert.equal(h.P.length,12);assert.equal(h.Q.length,12);
 assert.equal(h.P[11].n,'كيك شوكولاتة');assert.equal(h.P[11].c,'كيك شوكولاتة');assert.equal(h.P[11].p,450);assert.equal(h.P[11].available,true);assert.equal(h.P[11].i,'assets/products/product-placeholder.svg');
 assert.deepEqual(Array.from(h.ctx.CATS),['الكل','كيك شوكولاتة']);
 assert.deepEqual(h.asideButtons.map(b=>b.textContent),['الكل','كيك شوكولاتة']);
 assert.equal(h.asideButtons[1].dataset.c,'كيك شوكولاتة');
 assert.ok(h.redraws()>0);
 // a later refresh without the trailing product shrinks the local catalogue back
 d.rows.pop();h.events.visibilitychange();await tick();
 assert.equal(h.P.length,11);assert.equal(h.Q.length,11);
 assert.deepEqual(Array.from(h.ctx.CATS),['الكل']);
});
test('an appended product without a usable category is rejected',async()=>{
 const extra={item_index:11,name_ar:'بدون فئة',name_en:'No category',description_ar:null,description_en:null,price:100,available:true,image_path:null,price_confirmed:true};
 const h=setup({rows:[...rows(),extra]});await tick();
 assert.equal(h.ctx.catalogReady,false);
 assert.match(h.status.textContent,/تعذر تحميل/);
});
test('existing rows may omit the category and keep their baseline grouping',async()=>{
 const h=setup({rows:rows()});await tick();
 assert.equal(h.ctx.catalogReady,true);
 assert.equal(h.P.length,11);
 assert.deepEqual(Array.from(h.ctx.CATS),['الكل']);
 assert.equal(h.asideButtons.length,0);
});
