-- Staff-only edits with optimistic concurrency and an audit trail. Totals are recomputed server-side.
create table if not exists sweetstation.order_edit_audit (
  id bigint generated always as identity primary key,
  order_id uuid not null references sweetstation.orders(id),
  staff_id uuid not null references auth.users(id),
  edited_at timestamptz not null default now(),
  before_data jsonb not null,
  after_data jsonb not null
);
alter table sweetstation.order_edit_audit enable row level security;
revoke all on sweetstation.order_edit_audit from public, anon, authenticated;
create or replace function public.ss_edit_order_details(p_id uuid, p_expected_version integer, p_name text, p_phone text, p_address text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare old_order sweetstation.orders%rowtype; updated sweetstation.orders%rowtype;
  item jsonb; menu_row sweetstation.menu%rowtype; built jsonb := '[]'::jsonb;
  idx integer; qty integer; price integer; subtotal_new integer := 0; seen integer[] := '{}';
  name_new text := btrim(coalesce(p_name,'')); phone_new text := regexp_replace(coalesce(p_phone,''),'[[:space:]-]','','g'); address_new text := btrim(coalesce(p_address,''));
begin
  if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
  if length(name_new) not between 1 and 100 or phone_new !~ '^(\+?20|0)1[0125][0-9]{8}$' or length(address_new)>500 then raise exception 'بيانات العميل غير صالحة'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 8 then raise exception 'الأصناف غير صالحة'; end if;
  select * into old_order from sweetstation.orders where id=p_id for update;
  if not found or old_order.version is distinct from p_expected_version then raise exception 'الطلب اتغير أو غير موجود، حدّث القائمة'; end if;
  if old_order.fulfillment='توصيل' and length(address_new)=0 then raise exception 'العنوان مطلوب للتوصيل'; end if;
  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) is distinct from 'object' or coalesce(item->>'index','') !~ '^[0-7]$'
      or coalesce(item->>'quantity','') !~ '^[0-9]{1,2}$' or coalesce(item->>'price','') !~ '^[0-9]{1,6}$'
      then raise exception 'الصنف أو الكمية أو السعر غير صالح'; end if;
    idx:=(item->>'index')::integer; qty:=(item->>'quantity')::integer; price:=(item->>'price')::integer;
    if qty<1 or qty>50 or price>100000 or idx=any(seen) then raise exception 'الصنف مكرر أو الكمية أو السعر غير صالح'; end if;
    select * into menu_row from sweetstation.menu where item_index=idx;
    if not found then raise exception 'الصنف غير موجود'; end if;
    seen:=array_append(seen,idx);subtotal_new:=subtotal_new+qty*price;
    built:=built||jsonb_build_array(jsonb_build_object('index',idx,'name',menu_row.name,'quantity',qty,'price',price));
  end loop;
  update sweetstation.orders set customer_name=name_new,phone=phone_new,address=address_new,items=built,subtotal=subtotal_new,total=subtotal_new+old_order.delivery_fee,
    payment_status=case when old_order.payment_status='مدفوع' and (old_order.items is distinct from built or old_order.subtotal<>subtotal_new) then 'بانتظار المراجعة' else old_order.payment_status end,
    version=version+1 where id=p_id returning * into updated;
  insert into sweetstation.order_edit_audit(order_id,staff_id,before_data,after_data) values(p_id,auth.uid(),to_jsonb(old_order),to_jsonb(updated));
  return to_jsonb(updated);
end $$;
revoke all on function public.ss_edit_order_details(uuid,integer,text,text,text,jsonb) from public, anon;
grant execute on function public.ss_edit_order_details(uuid,integer,text,text,text,jsonb) to authenticated;
