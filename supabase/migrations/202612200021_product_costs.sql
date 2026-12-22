-- Manual current cost per stock base unit (EGP). Existing stock, receipts and
-- orders are not repriced. NULL means unknown, not zero.
alter table sweetstation.inventory_materials add column unit_cost numeric(18,6) check(unit_cost is null or unit_cost between 0 and 1000000);
alter table sweetstation.inventory_materials add column cost_revision integer not null default 0;
create function public.ss_inventory_set_unit_cost(p_material uuid,p_cost numeric,p_revision integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare before_row sweetstation.inventory_materials%rowtype; after_row sweetstation.inventory_materials%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_cost is not null and (p_cost::text in ('NaN','Infinity','-Infinity') or p_cost < 0 or p_cost > 1000000 or p_cost <> round(p_cost,6)) then raise exception 'سعر وحدة الخامة غير صالح'; end if;
 select * into before_row from sweetstation.inventory_materials where id=p_material for update;
 if not found or before_row.cost_revision is distinct from p_revision then raise exception 'سعر الخامة اتغير أو الخامة غير موجودة؛ حدّث الصفحة'; end if;
 update sweetstation.inventory_materials set unit_cost=p_cost,cost_revision=cost_revision+1 where id=p_material returning * into after_row;
 insert into sweetstation.inventory_config_audit(action,before_value,after_value,staff_id) values ('unit_cost',to_jsonb(before_row),to_jsonb(after_row),auth.uid());
 return true;
end $$;
revoke all on function public.ss_inventory_set_unit_cost(uuid,numeric,integer) from public,anon;
grant execute on function public.ss_inventory_set_unit_cost(uuid,numeric,integer) to authenticated;

create table sweetstation.cost_settings(singleton boolean primary key default true check(singleton), started_at timestamptz);
insert into sweetstation.cost_settings(singleton) values(true);
create table sweetstation.order_cost_snapshots(
 order_id uuid primary key, captured_at timestamptz not null default clock_timestamp(),
 items_snapshot jsonb not null, breakdown jsonb not null, complete boolean not null,
 ingredient_cost numeric(36,6), check ((complete and ingredient_cost is not null) or (not complete and ingredient_cost is null))
);
alter table sweetstation.cost_settings enable row level security;
alter table sweetstation.order_cost_snapshots enable row level security;
revoke all on sweetstation.cost_settings,sweetstation.order_cost_snapshots from public,anon,authenticated;

-- One SQL statement gives each quote a consistent snapshot of recipe, mapping,
-- material and price data. An incomplete quote is never converted to zero.
create function sweetstation.cost_quote(p_items jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
with items as (
 select ord, x,
 case when coalesce(x->>'index','') ~ '^([0-9]|10)$' then (x->>'index')::integer end idx,
 case when coalesce(x->>'quantity','') ~ '^[0-9]{1,2}$' then (x->>'quantity')::numeric end qty
 from jsonb_array_elements(case when jsonb_typeof(p_items)='array' then p_items else '[]'::jsonb end) with ordinality as a(x,ord)
), expanded as (
 select i.ord,i.idx,i.qty, mp.recipe_id,mp.recipe_revision,mp.yield_per_item,r.revision,r.base_yield,
        p.ord as part_order,p.part,m.id material_id,m.name material_name,m.unit,m.unit_cost,
        coalesce(sweetstation.inventory_mapping_valid(i.idx),false) as mapping_valid
 from items i
 left join sweetstation.inventory_product_recipes mp on mp.item_index=i.idx
 left join sweetstation.recipes r on r.id=mp.recipe_id
 left join lateral jsonb_array_elements(coalesce(r.ingredients,'[]'::jsonb)) with ordinality as p(part,ord) on true
 left join sweetstation.inventory_materials m on m.id=mp.material_ids[p.ord::integer]
), per_item as (
 select ord,idx,qty,recipe_id,recipe_revision,yield_per_item,base_yield,
 bool_and(coalesce(idx is not null and qty between 1 and 50 and mapping_valid and part_order is not null and material_id is not null and unit_cost is not null,false)) as complete,
 sum(round((part->>'amount')::numeric * qty * yield_per_item / nullif(base_yield,0),6) * unit_cost) as cost,
 jsonb_agg(jsonb_build_object('material_id',material_id,'name',material_name,'unit',unit,'unit_cost',unit_cost,'amount',case when part_order is not null and qty is not null and base_yield>0 then round((part->>'amount')::numeric * qty * yield_per_item/base_yield,6) end) order by part_order) as components
 from expanded group by ord,idx,qty,recipe_id,recipe_revision,yield_per_item,base_yield
), combined as (
 select count(*) n,coalesce(bool_and(complete),false) complete,sum(cost) cost,
 coalesce(jsonb_agg(jsonb_build_object('index',idx,'quantity',qty,'recipe_id',recipe_id,'recipe_revision',recipe_revision,'yield_per_item',yield_per_item,'base_yield',base_yield,'complete',complete,'components',components) order by ord),'[]'::jsonb) items from per_item
)
select jsonb_build_object('complete',complete and n>0,'total',case when complete and n>0 then round(cost,6) else null end,'items',items) from combined;
$$;
revoke all on function sweetstation.cost_quote(jsonb) from public,anon,authenticated;

create function sweetstation.cost_capture_order() returns trigger language plpgsql security definer set search_path='' as $$
declare quote jsonb; cutoff timestamptz;
begin
 select started_at into cutoff from sweetstation.cost_settings where singleton;
 if cutoff is null or new.order_status is distinct from 'قيد التحضير' or old.order_status is not distinct from 'قيد التحضير' or new.created_at < cutoff then return new; end if;
 if exists(select 1 from sweetstation.order_cost_snapshots where order_id=new.id) then return new; end if;
 quote:=sweetstation.cost_quote(new.items);
 insert into sweetstation.order_cost_snapshots(order_id,items_snapshot,breakdown,complete,ingredient_cost)
 values(new.id,new.items,quote,coalesce((quote->>'complete')::boolean,false),case when (quote->>'complete')::boolean then (quote->>'total')::numeric else null end) on conflict(order_id) do nothing;
 return new;
end $$;
create trigger ss_cost_capture_order after update of order_status on sweetstation.orders for each row execute function sweetstation.cost_capture_order();
revoke all on function sweetstation.cost_capture_order() from public,anon,authenticated;

create function public.ss_cost_products() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('item_index',m.item_index,'name_ar',m.display_name,'name_en',m.name_en,'price',m.price,'price_confirmed',m.price_confirmed,'available',m.available and m.price_confirmed,'quote',sweetstation.cost_quote(jsonb_build_array(jsonb_build_object('index',m.item_index,'quantity',1)))) order by m.item_index) from sweetstation.menu m),'[]'::jsonb);
end $$;
-- Activation is explicit after setup; no existing order is backfilled.
create function public.ss_cost_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 return jsonb_build_object('started_at',(select started_at from sweetstation.cost_settings where singleton));
end $$;
create function public.ss_cost_activate() returns jsonb language plpgsql security definer set search_path='' as $$
declare cutoff timestamptz; candidate record;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 select started_at into cutoff from sweetstation.cost_settings where singleton for update;
 if cutoff is not null then return jsonb_build_object('started_at',cutoff); end if;
 if not exists(select 1 from sweetstation.menu where available and price_confirmed) then raise exception 'لا توجد منتجات متاحة لتفعيل التكلفة'; end if;
 for candidate in select item_index from sweetstation.menu where available and price_confirmed order by item_index loop
  if not coalesce((sweetstation.cost_quote(jsonb_build_array(jsonb_build_object('index',candidate.item_index,'quantity',1)))->>'complete')::boolean,false) then raise exception 'راجع ربط الوصفة وأسعار الخامات لكل منتج متاح قبل تفعيل التكلفة'; end if;
 end loop;
 cutoff:=clock_timestamp();
 update sweetstation.cost_settings set started_at=cutoff where singleton;
 insert into sweetstation.inventory_config_audit(action,after_value,staff_id) values('activate_costs',jsonb_build_object('started_at',cutoff),auth.uid());
 return jsonb_build_object('started_at',cutoff);
end $$;
revoke all on function public.ss_cost_status(),public.ss_cost_activate() from public,anon;
grant execute on function public.ss_cost_status(),public.ss_cost_activate() to authenticated;
create function public.ss_cost_report(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 then raise exception 'اختار فترة صحيحة لا تزيد على ٣٦٦ يومًا'; end if;
 with chosen as (
  select o.*,s.complete,s.ingredient_cost,s.items_snapshot,
   (select coalesce(jsonb_agg(jsonb_build_array(x->>'index',x->>'quantity') order by (x->>'index')::integer),'[]'::jsonb) from jsonb_array_elements(o.items) x) as current_qty,
   (select coalesce(jsonb_agg(jsonb_build_array(x->>'index',x->>'quantity') order by (x->>'index')::integer),'[]'::jsonb) from jsonb_array_elements(coalesce(s.items_snapshot,'[]'::jsonb)) x) as captured_qty
  from sweetstation.orders o left join sweetstation.order_cost_snapshots s on s.order_id=o.id
  where o.created_at >= (p_from::timestamp at time zone 'Africa/Cairo') and o.created_at < ((p_to+1)::timestamp at time zone 'Africa/Cairo') and o.order_status<>'ملغي'
 ), marked as (select *,coalesce(complete and current_qty=captured_qty,false) as usable from chosen)
 select jsonb_build_object('basis','ingredient_contribution_v1','order_count',count(*),'complete_count',count(*) filter(where usable),'incomplete_count',count(*) filter(where not usable),
  'eligible_revenue',coalesce(sum(subtotal) filter(where usable),0),'eligible_cost',coalesce(sum(ingredient_cost) filter(where usable),0),
  'eligible_contribution',coalesce(sum(subtotal-ingredient_cost) filter(where usable),0),
  'total_contribution',case when count(*) filter(where not usable)=0 then coalesce(sum(subtotal-ingredient_cost) filter(where usable),0) else null end)
 into result from marked;
 return result;
end $$;
revoke all on function public.ss_cost_products(),public.ss_cost_report(date,date) from public,anon;
grant execute on function public.ss_cost_products(),public.ss_cost_report(date,date) to authenticated;
