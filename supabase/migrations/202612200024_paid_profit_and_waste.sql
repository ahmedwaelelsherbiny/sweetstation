-- Financial-only waste entries preserve the price at recording time and never
-- adjust inventory. A client request id makes retries safe after a timeout.
create table sweetstation.material_waste (
 request_id uuid primary key, waste_date date not null, material_id uuid not null references sweetstation.inventory_materials(id),
 material_name text not null, unit text not null, quantity numeric(22,6) not null, unit_cost numeric(18,6) not null,
 cost_revision integer not null, total_cost numeric(36,6) not null, reason text not null,
 staff_id uuid not null, created_at timestamptz not null default now(),
 voided_at timestamptz, voided_by uuid,
 check(quantity>0), check(unit_cost>=0), check(total_cost>=0)
);
alter table sweetstation.material_waste enable row level security;
revoke all on sweetstation.material_waste from public,anon,authenticated;
create function public.ss_record_material_waste(p_request_id uuid,p_date date,p_material uuid,p_quantity numeric,p_cost_revision integer,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old sweetstation.material_waste%rowtype; m sweetstation.inventory_materials%rowtype; result sweetstation.material_waste%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_request_id is null or p_date is null or p_date<date '2000-01-01' or p_date>date '2100-12-31' or p_material is null or p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity') or p_quantity<=0 or p_quantity>1000000000 or p_quantity<>round(p_quantity,6) or length(btrim(coalesce(p_reason,''))) not between 3 and 200 then raise exception 'راجع تاريخ وكمية وسبب الهدر'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into old from sweetstation.material_waste where request_id=p_request_id;
 if found then
  if old.waste_date is distinct from p_date or old.material_id is distinct from p_material or old.quantity is distinct from p_quantity or old.cost_revision is distinct from p_cost_revision or old.reason is distinct from btrim(p_reason) then raise exception 'محاولة مكررة ببيانات مختلفة'; end if;
  return to_jsonb(old);
 end if;
 select * into m from sweetstation.inventory_materials where id=p_material for share;
 if not found or m.cost_revision is distinct from p_cost_revision then raise exception 'الخامة أو سعرها اتغير؛ حدّث البيانات'; end if;
 if m.unit_cost is null then raise exception 'سجل سعر وحدة الخامة أولًا'; end if;
 insert into sweetstation.material_waste(request_id,waste_date,material_id,material_name,unit,quantity,unit_cost,cost_revision,total_cost,reason,staff_id)
 values(p_request_id,p_date,m.id,m.name,m.unit,p_quantity,m.unit_cost,m.cost_revision,round(p_quantity*m.unit_cost,6),btrim(p_reason),auth.uid()) returning * into result;
 return to_jsonb(result);
end $$;
create function public.ss_void_material_waste(p_request_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 update sweetstation.material_waste set voided_at=clock_timestamp(),voided_by=auth.uid() where request_id=p_request_id and voided_at is null;
 if not found and not exists(select 1 from sweetstation.material_waste where request_id=p_request_id and voided_at is not null) then raise exception 'سجل الهدر غير موجود'; end if;
 return true;
end $$;
revoke all on function public.ss_record_material_waste(uuid,date,uuid,numeric,integer,text),public.ss_void_material_waste(uuid) from public,anon;
grant execute on function public.ss_record_material_waste(uuid,date,uuid,numeric,integer,text),public.ss_void_material_waste(uuid) to authenticated;

-- Count only currently confirmed-paid orders, using their creation dates in Cairo.
-- Incomplete snapshots suppress the net rather than silently treating cost as zero.
create function public.ss_paid_net_profit_report(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; other_expenses numeric; purchases numeric; unclassified bigint; waste numeric; waste_rows jsonb;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 then raise exception 'اختار فترة صحيحة لا تزيد على ٣٦٦ يومًا'; end if;
 select coalesce(sum(amount) filter(where cost_class='other'),0),coalesce(sum(amount) filter(where cost_class='ingredients'),0),count(*) filter(where cost_class is null) into other_expenses,purchases,unclassified from sweetstation.expenses where expense_date between p_from and p_to;
 select coalesce(sum(total_cost),0) into waste from sweetstation.material_waste where waste_date between p_from and p_to and voided_at is null;
 select coalesce(jsonb_agg(to_jsonb(w) order by w.waste_date desc,w.created_at desc),'[]'::jsonb) into waste_rows from (select request_id,waste_date,material_name,unit,quantity,unit_cost,total_cost,reason,created_at from sweetstation.material_waste where waste_date between p_from and p_to and voided_at is null order by waste_date desc,created_at desc limit 100) w;
 with chosen as (
  select o.subtotal,s.ingredient_cost,s.complete,
   (select coalesce(jsonb_agg(jsonb_build_array(x->>'index',x->>'quantity') order by (x->>'index')::integer),'[]'::jsonb) from jsonb_array_elements(o.items) x) as current_qty,
   (select coalesce(jsonb_agg(jsonb_build_array(x->>'index',x->>'quantity') order by (x->>'index')::integer),'[]'::jsonb) from jsonb_array_elements(coalesce(s.items_snapshot,'[]'::jsonb)) x) as captured_qty
  from sweetstation.orders o left join sweetstation.order_cost_snapshots s on s.order_id=o.id
  where o.created_at >= (p_from::timestamp at time zone 'Africa/Cairo') and o.created_at < ((p_to+1)::timestamp at time zone 'Africa/Cairo') and o.order_status<>'ملغي' and o.payment_status='مدفوع'
 ), marked as (select *,coalesce(complete and current_qty=captured_qty,false) usable from chosen)
 select jsonb_build_object('basis','paid_net_profit_v2','orders',count(*),'incomplete_orders',count(*) filter(where not usable),
  'revenue',coalesce(sum(subtotal) filter(where usable),0),'ingredient_cost',coalesce(sum(ingredient_cost) filter(where usable),0),
  'other_expenses',other_expenses,'waste_cost',waste,'waste_rows',waste_rows,'ingredient_purchases_excluded',purchases,'unclassified_expenses',unclassified,
  'net_profit',case when count(*) filter(where not usable)=0 and unclassified=0 then coalesce(sum(subtotal-ingredient_cost) filter(where usable),0)-other_expenses-waste else null end) into result from marked;
 return result;
end $$;
revoke all on function public.ss_paid_net_profit_report(date,date) from public,anon;
grant execute on function public.ss_paid_net_profit_report(date,date) to authenticated;
create or replace function public.ss_inventory_delete_material(p_material uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare material sweetstation.inventory_materials%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 lock table sweetstation.recipes, sweetstation.inventory_product_recipes in share mode;
 select * into material from sweetstation.inventory_materials where id=p_material for update;
 if not found then raise exception 'الخامة غير موجودة؛ حدّث الصفحة'; end if;
 if material.balance<>0 then raise exception 'لا يمكن حذف خامة لها رصيد. راجع المخزن أولًا'; end if;
 if exists(select 1 from sweetstation.inventory_packages where material_id=p_material) then raise exception 'لا يمكن حذف خامة مرتبطة بعبوة باركود'; end if;
 if exists(select 1 from sweetstation.inventory_movements where material_id=p_material) then raise exception 'لا يمكن حذف خامة لها حركات مخزون؛ حفاظًا على السجل'; end if;
 if exists(select 1 from sweetstation.material_waste where material_id=p_material) then raise exception 'لا يمكن حذف خامة لها سجل هدر؛ حفاظًا على السجل'; end if;
 if exists(select 1 from sweetstation.recipes r cross join lateral jsonb_array_elements(r.ingredients) part where part->>'material_id'=p_material::text) or exists(select 1 from sweetstation.inventory_product_recipes where p_material=any(material_ids)) then raise exception 'لا يمكن حذف خامة مرتبطة بوصفة أو منتج؛ أزل الربط أولًا'; end if;
 delete from sweetstation.inventory_materials where id=p_material;
 insert into sweetstation.inventory_config_audit(action,before_value,staff_id) values('delete_material',to_jsonb(material),auth.uid());
 return true;
end $$;
