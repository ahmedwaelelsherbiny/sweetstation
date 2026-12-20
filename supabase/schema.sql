-- Sweet Station / Supabase. Run in the project's SQL editor once.
-- Uses a dedicated namespace; do not expose a service-role key in browser code.
create schema if not exists sweetstation;
revoke all on schema sweetstation from public, anon, authenticated;

create table if not exists sweetstation.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists sweetstation.menu (
  item_index smallint primary key check (item_index between 0 and 7),
  name text not null,
  price integer not null check (price >= 0),
  available boolean not null default true
);
-- These prices are EXAMPLES and must be confirmed before accepting real orders.
insert into sweetstation.menu(item_index,name,price) values
(0,'تيراميسو كلاسيك - كاملة',120),(1,'ليوبارد تيراميسو - كاملة',250),
(2,'تشيز كيك بلوبيري - كاملة',550),(3,'كوكي باي بالشوكولاتة - كاملة',300),
(4,'تيراميسو كلاسيك - قطعة',40),(5,'ليوبارد تيراميسو - قطعة',60),
(6,'تشيز كيك بلوبيري - قطعة',95),(7,'كوكي باي بالشوكولاتة - قطعة',70)
on conflict(item_index) do nothing;
create table if not exists sweetstation.orders (
  id uuid primary key,
  created_at timestamptz not null default now(),
  customer_name text not null,
  phone text not null,
  fulfillment text not null,
  address text not null default '',
  payment_method text not null,
  notes text not null default '',
  items jsonb not null,
  subtotal integer not null,
  delivery_fee integer not null,
  total integer not null,
  order_status text not null default 'جديد',
  payment_status text not null,
  version integer not null default 0
);
alter table sweetstation.staff enable row level security;
alter table sweetstation.menu enable row level security;
alter table sweetstation.orders enable row level security;
revoke all on all tables in schema sweetstation from public, anon, authenticated;

-- Wrapper in public is deliberately callable by authenticated users, but only
-- reveals whether the currently authenticated account is staff.
create or replace function public.ss_is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists
    (select 1 from sweetstation.staff where user_id = auth.uid());
$$;
revoke all on function public.ss_is_staff() from public, anon;
grant execute on function public.ss_is_staff() to authenticated;

-- Do not grant direct table access. The RPC returns rows only after checking membership.
create or replace function public.ss_list_orders()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into result
    from (select * from sweetstation.orders order by created_at desc limit 200) t;
  return result;
end $$;
revoke all on function public.ss_list_orders() from public, anon;
grant execute on function public.ss_list_orders() to authenticated;

create or replace function public.ss_update_order(p_id uuid,p_expected_version integer,p_order_status text,p_payment_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result sweetstation.orders;
begin
  if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
  if p_order_status is null or p_order_status not in ('جديد','قيد التحضير','جاهز','تم التسليم','ملغي')
    or p_payment_status is null or p_payment_status not in ('غير مدفوع','بانتظار المراجعة','مدفوع') then raise exception 'حالة غير صالحة'; end if;
  update sweetstation.orders set order_status=p_order_status,payment_status=p_payment_status,version=version+1
    where id=p_id and version=p_expected_version returning * into result;
  if not found then raise exception 'الطلب اتغير أو غير موجود، حدّث القائمة'; end if;
  return to_jsonb(result);
end $$;
revoke all on function public.ss_update_order(uuid,integer,text,text) from public, anon;
grant execute on function public.ss_update_order(uuid,integer,text,text) to authenticated;

-- Public creates orders through this validated RPC only; it cannot list or read customers.
-- Request UUID is generated once per attempt and reused for safe retries.
create or replace function public.ss_create_order(p_request_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text; v_phone text; v_way text; v_address text; v_pay text; v_notes text;
  v_q jsonb; v_qty integer; v_sum integer := 0; v_fee integer; v_items jsonb := '[]'::jsonb;
  v_item sweetstation.menu%rowtype; v_existing sweetstation.orders%rowtype; i integer;
begin
  if p_request_id is null or p_payload is null or jsonb_typeof(p_payload) <> 'object' or length(p_payload::text)>12000 then raise exception 'الطلب غير صالح'; end if;
  v_name:=btrim(coalesce(p_payload->>'name','')); v_phone:=regexp_replace(coalesce(p_payload->>'phone',''),'[[:space:]-]','','g');
  v_way:=coalesce(p_payload->>'way',''); v_address:=btrim(coalesce(p_payload->>'address',''));
  v_pay:=coalesce(p_payload->>'pay',''); v_notes:=btrim(coalesce(p_payload->>'notes','')); v_q:=p_payload->'q';
  if length(v_name)<1 or length(v_name)>100 or v_phone !~ '^(\+?20|0)1[0125][0-9]{8}$'
    or v_way not in ('توصيل','استلام') or (v_way='توصيل' and length(v_address)=0) or length(v_address)>500 or length(v_notes)>500
    or v_pay not in ('كاش عند الاستلام','InstaPay','محفظة إلكترونية') then raise exception 'بيانات العميل أو الدفع غير صالحة'; end if;
  if jsonb_typeof(v_q) is distinct from 'array' or jsonb_array_length(v_q)<>8 then raise exception 'السلة غير صالحة'; end if;
  if coalesce(p_payload->>'expectedSubtotal','') !~ '^[0-9]{1,8}$' then raise exception 'إجمالي غير صالح'; end if;
  -- Return the original receipt for an identical retry even if menu prices changed.
  select * into v_existing from sweetstation.orders where id=p_request_id;
  if found then
    if v_existing.customer_name<>v_name or v_existing.phone<>v_phone or v_existing.fulfillment<>v_way or v_existing.address<>v_address
      or v_existing.payment_method<>v_pay or v_existing.notes<>v_notes or v_existing.subtotal<>(p_payload->>'expectedSubtotal')::integer
      then raise exception 'رقم الطلب مستخدم لبيانات مختلفة'; end if;
    for i in 0..7 loop
      if jsonb_typeof(v_q->i) <> 'number' or (v_q->>i) !~ '^[0-9]{1,2}$' then raise exception 'كمية غير صالحة'; end if;
      v_qty:=(v_q->>i)::integer;
      if v_qty>50 or (v_qty>0 and not (v_existing.items @> jsonb_build_array(jsonb_build_object('index',i,'quantity',v_qty))))
        or (v_qty=0 and (v_existing.items @> jsonb_build_array(jsonb_build_object('index',i))))
        then raise exception 'رقم الطلب مستخدم لبيانات مختلفة'; end if;
    end loop;
    return jsonb_build_object('id',v_existing.id,'subtotal',v_existing.subtotal,'delivery_fee',v_existing.delivery_fee,'total',v_existing.total);
  end if;
  for i in 0..7 loop
    if jsonb_typeof(v_q->i) <> 'number' or (v_q->>i) !~ '^[0-9]{1,2}$' then raise exception 'كمية غير صالحة'; end if;
    v_qty:=(v_q->>i)::integer;
    if v_qty>50 then raise exception 'الكمية كبيرة جدًا'; end if;
    if v_qty>0 then
      select * into v_item from sweetstation.menu where item_index=i and available=true;
      if not found then raise exception 'منتج غير متاح'; end if;
      v_sum:=v_sum+v_item.price*v_qty;
      v_items:=v_items||jsonb_build_array(jsonb_build_object('index',i,'name',v_item.name,'quantity',v_qty,'price',v_item.price));
    end if;
  end loop;
  if jsonb_array_length(v_items)=0 then raise exception 'السلة فارغة'; end if;
  if (p_payload->>'expectedSubtotal')::integer<>v_sum then raise exception 'الأسعار تغيرت؛ تواصل مع المحل قبل الطلب'; end if;
  v_fee:=case when v_way='توصيل' then 20 else 0 end;
  insert into sweetstation.orders(id,customer_name,phone,fulfillment,address,payment_method,notes,items,subtotal,delivery_fee,total,payment_status)
    values(p_request_id,v_name,v_phone,v_way,v_address,v_pay,v_notes,v_items,v_sum,v_fee,v_sum+v_fee,case when v_pay='كاش عند الاستلام' then 'غير مدفوع' else 'بانتظار المراجعة' end)
    on conflict(id) do nothing;
  select * into v_existing from sweetstation.orders where id=p_request_id;
  if v_existing.customer_name<>v_name or v_existing.phone<>v_phone or v_existing.fulfillment<>v_way or v_existing.address<>v_address
    or v_existing.payment_method<>v_pay or v_existing.notes<>v_notes or v_existing.items<>v_items then raise exception 'رقم الطلب مستخدم لبيانات مختلفة'; end if;
  return jsonb_build_object('id',v_existing.id,'subtotal',v_existing.subtotal,'delivery_fee',v_existing.delivery_fee,'total',v_existing.total);
end $$;
revoke all on function public.ss_create_order(uuid,jsonb) from public;
-- Preview only: do not grant order creation until anti-abuse controls, prices and end-to-end tests are complete.
revoke execute on function public.ss_create_order(uuid,jsonb) from anon,authenticated;
