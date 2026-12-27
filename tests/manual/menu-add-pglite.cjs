const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
(async()=>{
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create schema storage;
create table storage.buckets(id text primary key,name text,public bool,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;`);
await db.exec(fs.readFileSync('supabase/schema.sql','utf8'));
for(const f of fs.readdirSync('supabase/migrations').filter(f=>f!=='202612200010_order_alert.sql').sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
const q=async(s,a=[])=>(await db.query(s,a)).rows;
const uid=crypto.randomUUID();
await db.exec(`insert into auth.users values('${uid}');insert into sweetstation.staff values('${uid}');select set_config('request.jwt.claim.sub','${uid}',false)`);
const initialCount=(await q(`select count(*)::int n from sweetstation.menu`))[0].n;
const firstAdded=initialCount,secondAdded=initialCount+1,liveCount=initialCount+2;

// The owner-requested cheesecake flavours are present without changing blueberry.
const flavours=await q(`select item_index,display_name,price,category,available,price_confirmed from sweetstation.menu where item_index between 11 and 17 order by item_index`);
assert.deepEqual(flavours.map(r=>[r.item_index,r.display_name,r.price]),[
 [11,'تشيز كيك شوكولاتة - عائلي',600],
 [12,'تشيز كيك لوتوس - عائلي',600],
 [13,'تشيز كيك كيندر - عائلي',600],
 [14,'تشيز كيك سنكرز - عائلي',600],
 [15,'تشيز كيك فستق - عائلي',600],
 [16,'تشيز كيك كراميل - عائلي',600],
 [17,'تشيز كيك فراولة - عائلي',600]
]);
for(const row of flavours){assert.equal(row.category,'تشيز كيك');assert.equal(row.available,true);assert.equal(row.price_confirmed,true)}
assert.equal((await q(`select count(*)::int n from sweetstation.menu where item_index in (2,6) and display_name like '%بلوبيري%'`))[0].n,2);

// The new writer is authenticated-only: anon keeps read-only access to the menu.
assert.equal((await q(`select has_function_privilege('anon','public.ss_insert_menu(text,text,integer,text,text,text,text,boolean)','execute') as ok`))[0].ok,false);
assert.equal((await q(`select has_function_privilege('authenticated','public.ss_insert_menu(text,text,integer,text,text,text,text,boolean)','execute') as ok`))[0].ok,true);
// Both reads now carry the category of every row.
const staffRows=await q(`select public.ss_staff_menu()`);
assert.equal(staffRows[0]['ss_staff_menu'].length,initialCount);
assert.equal(staffRows[0]['ss_staff_menu'][0].category,'تيراميسو');
assert.equal(staffRows[0]['ss_staff_menu'][5].category,'تيراميسو');
const publicRows=await q(`select public.ss_public_menu()`);
assert.equal(publicRows[0]['ss_public_menu'][3].category,'كوكيز');

// Staff inserts a priced product with its category.
const ins=await q(`select public.ss_insert_menu('كيك شوكولاتة','Chocolate Cake',450,'كيك شوكولاتة',null,null,null,true)`);
assert.equal(ins[0]['ss_insert_menu'].item_index,firstAdded);
assert.equal(ins[0]['ss_insert_menu'].revision,1);
const ins2=await q(`select public.ss_insert_menu('مشروب غازي','Soda',25,'مشروبات',null,null,null,true)`);
assert.equal(ins2[0]['ss_insert_menu'].item_index,secondAdded);
// The catalogue grew for every reader, with the new category visible.
const grown=await q(`select public.ss_public_menu()`);
assert.equal(grown[0]['ss_public_menu'].length,liveCount);
assert.equal(grown[0]['ss_public_menu'][secondAdded].category,'مشروبات');
assert.equal(grown[0]['ss_public_menu'][secondAdded].price,25);
assert.equal((await q(`select count(*)::int n from sweetstation.menu_edit_audit`))[0].n,2);

// Validation: bad price, bad category, and a non-staff caller all fail.
await assert.rejects(q(`select public.ss_insert_menu('x','y',-1,'فئة',null,null,null,true)`),/غير صالح/);
await assert.rejects(q(`select public.ss_insert_menu('x','y',10,'   ',null,null,null,true)`),/غير صالح/);
const outsider=crypto.randomUUID();
await db.exec(`insert into auth.users values('${outsider}');select set_config('request.jwt.claim.sub','${outsider}',false)`);
await assert.rejects(q(`select public.ss_insert_menu('x','y',10,'فئة',null,null,null,true)`),/غير مصرح/);
await db.exec(`select set_config('request.jwt.claim.sub','${uid}',false)`);

// Order guards: carts and expected lists must match the live catalogue length.
const prices=(await q(`select jsonb_agg(price order by item_index) j from sweetstation.menu`))[0].j;
const names=(await q(`select jsonb_agg(display_name order by item_index) j from sweetstation.menu`))[0].j;
const cartLive=()=>{const a=Array(liveCount).fill(0);a[0]=1;return a};
const scheduleDate=(await q(`select ((now() at time zone 'Africa/Cairo')::date + 2)::text d`))[0].d;
const base={name:'عميل',phone:'01000000000',way:'استلام',pay:'كاش عند الاستلام',notes:'',deliveryDate:scheduleDate,deliveryTime:'18:30',q:cartLive(),expectedPrices:prices,expectedNames:names,expectedSubtotal:'0'};
const id=()=>crypto.randomUUID();
await assert.rejects(q(`select public.ss_create_order($1,$2::jsonb)`,[id(),JSON.stringify({...base,q:Array(liveCount+1).fill(0)})]),/السلة غير صالحة/);
await assert.rejects(q(`select public.ss_create_order($1,$2::jsonb)`,[id(),JSON.stringify({...base,expectedPrices:prices.slice(0,11)})]),/الأسعار غير صالحة/);
await assert.rejects(q(`select public.ss_create_order($1,$2::jsonb)`,[id(),JSON.stringify({...base,expectedNames:names.slice(0,11)})]),/المنيو اتغير/);
// Legacy eleven-long expected lists (with a padded cart) are rejected too.
const legacyQ=cartLive().slice(0,11);
await assert.rejects(q(`select public.ss_create_order($1,$2::jsonb)`,[id(),JSON.stringify({...base,q:legacyQ,expectedPrices:prices.slice(0,11),expectedNames:undefined})]),/الأسعار غير صالحة/);

// A cart using the staff-added product prices and names correctly.
const orderId=id();
const cart={...base,q:Array(liveCount).fill(0),expectedSubtotal:'450'};
cart.q[firstAdded]=1;
const receipt=await q(`select public.ss_create_order($1,$2::jsonb)`,[orderId,JSON.stringify(cart)]);
assert.equal(receipt[0]['ss_create_order'].subtotal,450);
assert.equal(receipt[0]['ss_create_order'].total,450);

// Staff edits the order: the new item is editable, an unknown index is not.
const order=await q(`select version from sweetstation.orders where id=$1`,[orderId]);
await q(`select public.ss_edit_order_details($1,$2,'عميل','01000000000','',$3::jsonb)`,[orderId,order[0].version,JSON.stringify([{index:firstAdded,quantity:1,price:450}])]);
// the staff-added soda is editable too
const v2=(await q(`select version from sweetstation.orders where id=$1`,[orderId]))[0].version;
await q(`select public.ss_edit_order_details($1,$2,'عميل','01000000000','',$3::jsonb)`,[orderId,v2,JSON.stringify([{index:secondAdded,quantity:1,price:25}])]);
const v3=(await q(`select version from sweetstation.orders where id=$1`,[orderId]))[0].version;
await assert.rejects(q(`select public.ss_edit_order_details($1,$2,'عميل','01000000000','',$3::jsonb)`,[orderId,v3,JSON.stringify([{index:99,quantity:1,price:25}])]),/الصنف أو الكمية أو السعر غير صالح/);
await assert.rejects(q(`select public.ss_edit_order_details($1,$2,'عميل','01000000000','',$3::jsonb)`,[orderId,v3+1,JSON.stringify([])]),/الأصناف غير صالحة/);
console.log('menu-add pglite: ALL ASSERTIONS PASSED');
process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
