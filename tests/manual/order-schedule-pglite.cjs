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
  // pg_net is a hosted Supabase extension and is not available in PGlite.
  for(const file of fs.readdirSync('supabase/migrations').filter(f=>f!=='202612200010_order_alert.sql').sort()){
    await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
  }
  const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
  const one=async(sql,args=[])=>(await q(sql,args))[0];

  // Fixed-clock tests make the Cairo noon boundary deterministic.
  await q(`select sweetstation.validate_order_schedule('2026-12-21'::date,'18:30'::time,'2026-12-20T11:59:59+02:00'::timestamptz)`);
  await assert.rejects(q(`select sweetstation.validate_order_schedule('2026-12-20'::date,'18:30'::time,'2026-12-20T12:00:00+02:00'::timestamptz)`),/قفل الحجز/);
  await assert.rejects(q(`select sweetstation.validate_order_schedule('2026-12-20'::date,'18:30'::time,'2026-12-20T12:00:01+02:00'::timestamptz)`),/قفل الحجز/);
  await assert.rejects(q(`select sweetstation.validate_order_schedule('2026-12-19'::date,'18:30'::time,'2026-12-20T09:00:00+02:00'::timestamptz)`),/اليوم أو بعده/);
  await assert.rejects(q(`select sweetstation.validate_order_schedule('2026-12-21'::date,'11:59'::time,'2026-12-20T09:00:00+02:00'::timestamptz)`),/بين 12:00/);
  await q(`select sweetstation.validate_order_schedule('2026-12-21'::date,'24:00'::time,'2026-12-20T09:00:00+02:00'::timestamptz)`);

  const future=(await one(`select ((now() at time zone 'Africa/Cairo')::date + 2)::text d`)).d;
  const today=(await one(`select (now() at time zone 'Africa/Cairo')::date::text d`)).d;
  const prices=(await one(`select jsonb_agg(price order by item_index) j from sweetstation.menu`)).j;
  const names=(await one(`select jsonb_agg(display_name order by item_index) j from sweetstation.menu`)).j;
  const cart=()=>{const value=Array(prices.length).fill(0);value[0]=1;return value};
  const base={name:'عميل تجريبي',phone:'01000000000',way:'استلام',pay:'كاش عند الاستلام',notes:'',q:cart(),expectedPrices:prices,expectedNames:names,expectedSubtotal:String(prices[0])};
  const create=async(payload,id=crypto.randomUUID())=>(await one(`select public.ss_create_order($1,$2::jsonb) r`,[id,JSON.stringify(payload)])).r;
  const scheduled={...base,deliveryDate:future,deliveryTime:'18:30'};

  // A new scheduled order is persisted and an identical retry is idempotent.
  const id=crypto.randomUUID();
  const receipt=await create(scheduled,id);
  assert.equal(receipt.id,id);
  const saved=await one(`select delivery_date::text d,delivery_time::text t from sweetstation.orders where id=$1`,[id]);
  assert.equal(saved.d,future);
  assert.match(saved.t,/^18:30/);
  assert.equal((await create(scheduled,id)).id,id);
  assert.equal((await one(`select count(*)::int n from sweetstation.orders where id=$1`,[id])).n,1);

  // Legacy rows keep NULL scheduling and accept their original payload.
  await q(`update sweetstation.orders set delivery_date=null,delivery_time=null where id=$1`,[id]);
  assert.equal((await create(base,id)).id,id);
  const legacy=await one(`select delivery_date,delivery_time from sweetstation.orders where id=$1`,[id]);
  assert.equal(legacy.delivery_date,null);
  assert.equal(legacy.delivery_time,null);

  // The retry branch runs before clock validation, even if the appointment is
  // now today/after the cutoff. Changing the appointment is still rejected.
  const retryId=crypto.randomUUID();
  await create({...base,deliveryDate:future,deliveryTime:'18:00'},retryId);
  await q(`update sweetstation.orders set delivery_date=$2::date,delivery_time='18:00'::time where id=$1`,[retryId,today]);
  assert.equal((await create({...base,deliveryDate:today,deliveryTime:'18:00'},retryId)).id,retryId);
  await assert.rejects(create({...base,deliveryDate:today,deliveryTime:'19:00'},retryId),/بيانات مختلفة/);

  // New orders cannot bypass scheduling or the existing menu/payment guards.
  await assert.rejects(create(base),/اختر تاريخ وساعة التسليم/);
  await assert.rejects(create({...base,deliveryDate:future,deliveryTime:'11:59'}),/بين 12:00/);
  await assert.rejects(create({...base,deliveryDate:'2026-02-30',deliveryTime:'18:00'}),/غير صالح/);
  await assert.rejects(create({...base,deliveryDate:'2000-01-01',deliveryTime:'18:00'}),/اليوم أو بعده/);
  await assert.rejects(create({...scheduled,pay:'بطاقة بنكية'}),/بيانات العميل أو الدفع غير صالحة/);
  await assert.rejects(create({...scheduled,q:Array(prices.length+1).fill(0)}),/السلة غير صالحة/);

  // 00:00 is normalized to Postgres' end-of-day 24:00 representation.
  const midnightId=crypto.randomUUID();
  await create({...base,deliveryDate:future,deliveryTime:'00:00'},midnightId);
  const midnight=await one(`select delivery_time::text t from sweetstation.orders where id=$1`,[midnightId]);
  assert.match(midnight.t,/^24:00/);

  // Staff reads include the appointment; public tracking does not leak other
  // customer/payment fields. Staff detail edits cannot alter the appointment.
  const uid=crypto.randomUUID();
  await q(`insert into auth.users values($1)`,[uid]);
  await q(`insert into sweetstation.staff values($1)`,[uid]);
  await q(`select set_config('request.jwt.claim.sub',$1,false)`,[uid]);
  const listed=await one(`select public.ss_list_orders() r`);
  assert.ok(listed.r.some(row=>row.id===retryId&&row.delivery_date===today));
  const tracked=await one(`select public.ss_track_order($1) r`,[retryId]);
  assert.equal(tracked.r.delivery_date,today);
  assert.match(tracked.r.delivery_time,/^18:00/);
  for(const key of ['customer_name','phone','address','payment_method','payment_status'])assert.equal(key in tracked.r,false);
  const version=(await one(`select version from sweetstation.orders where id=$1`,[retryId])).version;
  await q(`select public.ss_edit_order_details($1,$2,'عميل تجريبي','01000000000','',$3::jsonb)`,[retryId,version,JSON.stringify([{index:0,quantity:1,price:prices[0]}])]);
  const afterEdit=await one(`select delivery_date::text d,delivery_time::text t from sweetstation.orders where id=$1`,[retryId]);
  assert.equal(afterEdit.d,today);
  assert.match(afterEdit.t,/^18:00/);
  assert.equal((await one(`select has_function_privilege('anon','public.ss_list_orders()','execute') ok`)).ok,false);
  assert.equal((await one(`select has_function_privilege('authenticated','public.ss_list_orders()','execute') ok`)).ok,true);
  assert.equal((await one(`select has_function_privilege('anon','sweetstation.validate_order_schedule(date,time,timestamptz)','execute') ok`)).ok,false);

  console.log('order schedule pglite: ALL ASSERTIONS PASSED');
  await db.close();
})().catch(error=>{console.error(error);process.exit(1)});
