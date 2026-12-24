const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class El{constructor(tag=''){this.tag=tag;this.dataset={};this.children=[];this.events={};this.value='';this.hidden=false;this.disabled=false;this.files=[];this.checked=false;this.textContent=''}append(...v){this.children.push(...v)}prepend(...v){this.children.unshift(...v)}replaceChildren(...v){this.children=v}reset(){}setAttribute(k,v){this[k]=v}addEventListener(k,f){this.events[k]=f}}
function setup({allowed=true,confirmed=false,two=false,confirmResult=true}={}){const ids={};for(const n of ['login','dashboard','email','password','signin','products','message','refresh','login-form','logout','add-product','add-product-form','add-name-ar','add-name-en','add-price','add-category','category-options','add-description-ar','add-description-en','add-available','add-image','add-save','add-message'])ids[n]=new El();ids.dashboard.hidden=true;ids.email.value='staff@example.com';ids.password.value='password';const row={item_index:5,name_ar:'ليوبارد',name_en:'Leopard',description_ar:'وصف',description_en:'Description',price:60,available:false,image_path:null,revision:2,price_confirmed:confirmed,category:'تيراميسو'},calls=[],uploads=[];const backend={config:()=>({base:'https://example.supabase.co',key:'public'}),async call(path,body,token){calls.push({path,body,token});if(path.includes('/auth/'))return{access_token:'staff',expires_in:3600};if(path.endsWith('ss_is_staff'))return allowed;if(path.endsWith('ss_staff_menu'))return two?[row,{...row,item_index:0}]:[row];if(path.endsWith('ss_update_menu'))return{revision:3};if(path.endsWith('ss_insert_menu'))return{item_index:11,revision:1};throw Error(path)}};const document={getElementById:id=>ids[id],createElement:tag=>new El(tag),addEventListener(){}};const crypto={randomUUID:()=> '11111111-1111-4111-8111-111111111111'},window={crypto};const ctx={document,window,crypto,confirm:()=>confirmResult,SweetBackend:backend,Date,Number,String,Array,fetch:async(url,opts)=>{uploads.push({url,opts});return{ok:true}}};vm.runInNewContext(fs.readFileSync('menu-admin.js','utf8'),ctx);return{ids,row,calls,uploads}}
const submit=e=>e.events.submit({preventDefault(){},target:e});
test('staff authorization is required before loading or editing the menu',async()=>{const h=setup({allowed:false});await submit(h.ids['login-form']);assert.equal(h.ids.dashboard.hidden,true);assert.equal(h.ids.password.value,'');assert.equal(h.calls.some(c=>c.path.endsWith('ss_staff_menu')),false)});
test('unconfirmed leopard price must be explicitly confirmed before enabling stock',async()=>{const h=setup();await submit(h.ids['login-form']);const form=h.ids.products.children[0],inputs=form.children.filter(x=>x.tag==='label').map(x=>x.children.find(c=>c.tag==='input'||c.tag==='textarea')),stock=inputs.find(x=>x.type==='checkbox'),confirmation=inputs.filter(x=>x.type==='checkbox')[1],price=inputs.find(x=>x.type==='number');stock.checked=true;await form.onsubmit({preventDefault(){}});assert.equal(h.calls.some(c=>c.path.endsWith('ss_update_menu')),false);confirmation.checked=true;price.value='90';await form.onsubmit({preventDefault(){}});const save=h.calls.find(c=>c.path.endsWith('ss_update_menu'));assert.equal(save.token,'staff');assert.equal(save.body.p_price,90);assert.equal(save.body.p_confirm_price,true);assert.equal(save.body.p_revision,2);assert.equal(save.body.p_available,true)});
test('photo upload accepts only small supported images and uses the staff session',async()=>{const h=setup({confirmed:true});await submit(h.ids['login-form']);let form=h.ids.products.children[0],inputs=form.children.filter(x=>x.tag==='label').map(x=>x.children.find(c=>c.tag==='input'||c.tag==='textarea')),file=inputs.find(x=>x.type==='file');file.files=[{type:'image/svg+xml',size:50}];await form.onsubmit({preventDefault(){}});assert.equal(h.uploads.length,0);file.files=[{type:'image/png',size:500}];await form.onsubmit({preventDefault(){}});assert.equal(h.uploads.length,1);assert.equal(h.uploads[0].opts.headers.Authorization,'Bearer staff');assert.match(h.uploads[0].url,/11111111-1111-4111-8111-111111111111\.png$/);assert.equal(h.calls.find(c=>c.path.endsWith('ss_update_menu')).body.p_image_path,'11111111-1111-4111-8111-111111111111.png')});

test('saving one product warns before discarding edits to another',async()=>{const h=setup({two:true,confirmed:true,confirmResult:false});await submit(h.ids['login-form']);const [first,second]=h.ids.products.children;second.events.input();await first.onsubmit({preventDefault(){}});assert.equal(h.calls.some(c=>c.path.endsWith('ss_update_menu')),false);h.ids.refresh.onclick();assert.equal(h.calls.filter(c=>c.path.endsWith('ss_staff_menu')).length,1)});

test('staff add a product with category, price and photo through the new form',async()=>{
 const h=setup();await submit(h.ids['login-form']);
 assert.ok(h.ids['category-options'].children.some(o=>o.value==='تيراميسو'));
 h.ids['add-name-ar'].value='كيك شوكولاتة';h.ids['add-name-en'].value='Chocolate Cake';
 h.ids['add-price'].value='450';h.ids['add-category'].value='كيك شوكولاتة';
 h.ids['add-description-ar'].value='وصف';h.ids['add-description-en'].value='Description';
 h.ids['add-available'].checked=true;
 h.ids['add-image'].files=[{type:'image/webp',size:2048,name:'cake.webp'}];
 await submit(h.ids['add-product-form']);
 const call=h.calls.find(c=>c.path.endsWith('ss_insert_menu'));
 assert.ok(call,'ss_insert_menu was called');
 assert.equal(call.body.p_name_ar,'كيك شوكولاتة');
 assert.equal(call.body.p_name_en,'Chocolate Cake');
 assert.equal(call.body.p_price,450);
 assert.equal(call.body.p_category,'كيك شوكولاتة');
 assert.equal(call.body.p_available,true);
 assert.match(call.body.p_image_path,/^[0-9a-f-]{36}\.webp$/);
 assert.match(h.ids.message.textContent,/تمت إضافة المنتج/);
 assert.equal(h.ids['add-save'].disabled,false);
});
test('the add form rejects a bad price without calling the server',async()=>{
 const h=setup();await submit(h.ids['login-form']);
 h.ids['add-name-ar'].value='كيك';h.ids['add-name-en'].value='Cake';
 h.ids['add-price'].value='abc';h.ids['add-category'].value='كيك';
 await submit(h.ids['add-product-form']);
 assert.equal(h.calls.some(c=>c.path.endsWith('ss_insert_menu')),false);
 assert.match(h.ids['add-message'].textContent,/راجع الاسم والسعر والفئة/);
});
