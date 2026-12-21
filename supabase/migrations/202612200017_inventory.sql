-- Inventory is initially inactive. No existing order or stock is modified.
-- Balances and movements are in explicit base units; no conversion is inferred.
create table sweetstation.inventory_settings (singleton boolean primary key default true check(singleton), active_since timestamptz);
insert into sweetstation.inventory_settings(singleton) values(true);
create table sweetstation.inventory_materials (
 id uuid primary key default gen_random_uuid(), name text not null check(length(btrim(name)) between 1 and 100),
 unit text not null check(length(btrim(unit)) between 1 and 30), balance numeric(22,6) not null default 0,
 created_at timestamptz not null default now()
);
create unique index inventory_materials_name_unit on sweetstation.inventory_materials(lower(btrim(name)),lower(btrim(unit)));
create table sweetstation.inventory_packages (
 barcode text primary key check(barcode ~ '^[0-9]{4,30}$'),
 material_id uuid not null references sweetstation.inventory_materials(id),
 amount numeric(12,3) not null check(amount>0 and amount<=1000000), revision integer not null default 0
);
create table sweetstation.inventory_product_recipes (
 item_index smallint primary key references sweetstation.menu(item_index),
 recipe_id uuid not null references sweetstation.recipes(id), recipe_revision integer not null,
 yield_per_item numeric(10,3) not null check(yield_per_item>0 and yield_per_item<=1000),
 material_ids uuid[] not null, revision integer not null default 0
);
create table sweetstation.inventory_consumptions (
 order_id uuid primary key, order_number integer, created_at timestamptz not null default now(),
 items_snapshot jsonb not null, staff_id uuid, latest_items jsonb, review_revision integer not null default 0, reviewed_revision integer not null default 0
);
create table sweetstation.inventory_config_audit (id bigint generated always as identity primary key, action text not null, before_value jsonb, after_value jsonb, staff_id uuid not null, created_at timestamptz not null default now());
create table sweetstation.inventory_review_audit (id bigint generated always as identity primary key, order_id uuid not null, revision integer not null, reason text not null, staff_id uuid not null, reviewed_at timestamptz not null default now());
create table sweetstation.inventory_movements (
 id bigint generated always as identity primary key, request_id uuid unique,
 material_id uuid not null references sweetstation.inventory_materials(id),
 amount numeric(22,6) not null check(amount<>0), kind text not null check(kind in ('receipt','adjustment','consumption')),
 order_id uuid, barcode text, package_count numeric(12,3), package_revision integer, reason text not null default '',
 staff_id uuid, created_at timestamptz not null default now(),
 unique(order_id,material_id,kind)
);
create index inventory_movements_material_date on sweetstation.inventory_movements(material_id,created_at desc);
alter table sweetstation.inventory_settings enable row level security;
alter table sweetstation.inventory_materials enable row level security;
alter table sweetstation.inventory_packages enable row level security;
alter table sweetstation.inventory_product_recipes enable row level security;
alter table sweetstation.inventory_consumptions enable row level security;
alter table sweetstation.inventory_review_audit enable row level security;
alter table sweetstation.inventory_config_audit enable row level security;
alter table sweetstation.inventory_movements enable row level security;
revoke all on sweetstation.inventory_settings,sweetstation.inventory_materials,sweetstation.inventory_packages,sweetstation.inventory_product_recipes,sweetstation.inventory_consumptions,sweetstation.inventory_movements,sweetstation.inventory_review_audit,sweetstation.inventory_config_audit from public,anon,authenticated;

create function public.ss_inventory_data() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 return jsonb_build_object(
  'active_since',(select active_since from sweetstation.inventory_settings where singleton),
  'materials',coalesce((select jsonb_agg(to_jsonb(m) || jsonb_build_object('consumed',coalesce((select -sum(v.amount) from sweetstation.inventory_movements v where v.material_id=m.id and v.kind='consumption'),0)) order by m.name,m.id) from sweetstation.inventory_materials m),'[]'::jsonb),
  'packages',coalesce((select jsonb_agg(to_jsonb(p) order by p.barcode) from sweetstation.inventory_packages p),'[]'::jsonb),
  'mappings',coalesce((select jsonb_agg(to_jsonb(x) order by x.item_index) from sweetstation.inventory_product_recipes x),'[]'::jsonb),
  'menu',coalesce((select jsonb_agg(jsonb_build_object('item_index',m.item_index,'name_ar',m.display_name,'name_en',m.name_en,'available',m.available and m.price_confirmed) order by m.item_index) from sweetstation.menu m),'[]'::jsonb),
  'recipes',coalesce((select jsonb_agg(to_jsonb(r) order by r.name,r.id) from sweetstation.recipes r),'[]'::jsonb),
  'reviews',coalesce((select jsonb_agg(jsonb_build_object('order_id',c.order_id,'order_number',c.order_number,'items_snapshot',c.items_snapshot,'latest_items',c.latest_items,'revision',c.review_revision) order by c.created_at) from sweetstation.inventory_consumptions c where c.review_revision>c.reviewed_revision),'[]'::jsonb),
  'movements',coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at desc,v.id desc) from (select id,material_id,amount,kind,order_id,barcode,package_count,reason,created_at from sweetstation.inventory_movements order by created_at desc,id desc limit 200) v),'[]'::jsonb)
 );
end $$;
create function public.ss_inventory_create_material(p_name text,p_unit text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r sweetstation.inventory_materials%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if length(btrim(coalesce(p_name,''))) not between 1 and 100 or length(btrim(coalesce(p_unit,''))) not between 1 and 30 then raise exception 'اسم الخامة والوحدة مطلوبان'; end if;
 insert into sweetstation.inventory_materials(name,unit) values(btrim(p_name),btrim(p_unit)) returning * into r;
 insert into sweetstation.inventory_config_audit(action,after_value,staff_id) values('create_material',to_jsonb(r),auth.uid());
 return to_jsonb(r);
end $$;
create function public.ss_inventory_create_package(p_barcode text,p_material uuid,p_amount numeric) returns jsonb language plpgsql security definer set search_path='' as $$
declare r sweetstation.inventory_packages%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if coalesce(p_barcode,'') !~ '^[0-9]{4,30}$' or p_amount is null or p_amount<=0 or p_amount>1000000 or p_amount<>round(p_amount,3) then raise exception 'الباركود أو كمية العبوة غير صالحة'; end if;
 if not exists(select 1 from sweetstation.inventory_materials where id=p_material) then raise exception 'الخامة غير موجودة'; end if;
 insert into sweetstation.inventory_packages(barcode,material_id,amount) values(p_barcode,p_material,p_amount) returning * into r;
 insert into sweetstation.inventory_config_audit(action,after_value,staff_id) values('create_package',to_jsonb(r),auth.uid());
 return to_jsonb(r);
end $$;
create function public.ss_inventory_update_package(p_barcode text,p_revision integer,p_material uuid,p_amount numeric) returns jsonb language plpgsql security definer set search_path='' as $$
declare old sweetstation.inventory_packages%rowtype; result sweetstation.inventory_packages%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_amount is null or p_amount<=0 or p_amount>1000000 or p_amount<>round(p_amount,3) then raise exception 'كمية العبوة غير صالحة'; end if;
 select * into old from sweetstation.inventory_packages where barcode=p_barcode for update;
 if not found or old.revision is distinct from p_revision then raise exception 'العبوة اتغيرت؛ حدّث الصفحة'; end if;
 if not exists(select 1 from sweetstation.inventory_materials where id=p_material) then raise exception 'الخامة غير موجودة'; end if;
 update sweetstation.inventory_packages set material_id=p_material,amount=p_amount,revision=revision+1 where barcode=p_barcode returning * into result;
 insert into sweetstation.inventory_config_audit(action,before_value,after_value,staff_id) values('update_package',to_jsonb(old),to_jsonb(result),auth.uid());
 return to_jsonb(result);
end $$;
create function public.ss_inventory_receive(p_request_id uuid,p_barcode text,p_count numeric,p_revision integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare package sweetstation.inventory_packages%rowtype; old sweetstation.inventory_movements%rowtype; result sweetstation.inventory_movements%rowtype; qty numeric;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_request_id is null or p_count is null or p_count<=0 or p_count>1000000 or p_count<>round(p_count,3) then raise exception 'كمية العبوات غير صالحة'; end if;
 -- Serialize retries of the same request before checking it.
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into old from sweetstation.inventory_movements where request_id=p_request_id;
 if found then
  if old.kind<>'receipt' or old.barcode is distinct from p_barcode or old.package_count is distinct from p_count or old.package_revision is distinct from p_revision then raise exception 'محاولة مكررة ببيانات مختلفة'; end if;
  return to_jsonb(old);
 end if;
 select * into package from sweetstation.inventory_packages where barcode=p_barcode for share;
 if not found then raise exception 'الباركود غير مسجل'; end if;
 if package.revision is distinct from p_revision then raise exception 'العبوة اتغيرت؛ حدّث الصفحة وابحث عن الباركود مجددًا'; end if;
 qty:=package.amount*p_count;
 update sweetstation.inventory_materials set balance=balance+qty where id=package.material_id;
 insert into sweetstation.inventory_movements(request_id,material_id,amount,kind,barcode,package_count,package_revision,staff_id) values(p_request_id,package.material_id,qty,'receipt',p_barcode,p_count,p_revision,auth.uid()) returning * into result;
 return to_jsonb(result);
end $$;
create function public.ss_inventory_adjust(p_request_id uuid,p_material uuid,p_delta numeric,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare old sweetstation.inventory_movements%rowtype; result sweetstation.inventory_movements%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_request_id is null or p_delta is null or p_delta=0 or abs(p_delta)>1000000000 or p_delta<>round(p_delta,6) or length(btrim(coalesce(p_reason,''))) not between 3 and 200 then raise exception 'الكمية أو سبب التسوية غير صالح'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into old from sweetstation.inventory_movements where request_id=p_request_id;
 if found then
  if old.kind<>'adjustment' or old.material_id is distinct from p_material or old.amount is distinct from p_delta or old.reason is distinct from btrim(p_reason) then raise exception 'محاولة مكررة ببيانات مختلفة'; end if;
  return to_jsonb(old);
 end if;
 update sweetstation.inventory_materials set balance=balance+p_delta where id=p_material;
 if not found then raise exception 'الخامة غير موجودة'; end if;
 insert into sweetstation.inventory_movements(request_id,material_id,amount,kind,reason,staff_id) values(p_request_id,p_material,p_delta,'adjustment',btrim(p_reason),auth.uid()) returning * into result;
 return to_jsonb(result);
end $$;
create function sweetstation.inventory_mapping_valid(p_index integer) returns boolean language plpgsql stable security definer set search_path='' as $$
declare mapping sweetstation.inventory_product_recipes%rowtype; recipe sweetstation.recipes%rowtype; part jsonb; n integer:=0; material sweetstation.inventory_materials%rowtype;
begin
 select * into mapping from sweetstation.inventory_product_recipes where item_index=p_index;
 if not found then return false; end if;
 select * into recipe from sweetstation.recipes where id=mapping.recipe_id;
 if not found or recipe.revision<>mapping.recipe_revision or cardinality(mapping.material_ids)<>jsonb_array_length(recipe.ingredients) then return false; end if;
 for part in select value from jsonb_array_elements(recipe.ingredients) loop
  n:=n+1;select * into material from sweetstation.inventory_materials where id=mapping.material_ids[n];
  if not found or material.unit<>btrim(part->>'unit') then return false; end if;
 end loop;
 return n>0;
end $$;
create function public.ss_inventory_map_recipe(p_index integer,p_recipe uuid,p_revision integer,p_yield numeric,p_material_ids uuid[],p_mapping_revision integer) returns boolean language plpgsql security definer set search_path='' as $$
declare recipe sweetstation.recipes%rowtype; n integer:=0; part jsonb; material sweetstation.inventory_materials%rowtype; before_map sweetstation.inventory_product_recipes%rowtype; after_map sweetstation.inventory_product_recipes%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if not exists(select 1 from sweetstation.menu where item_index=p_index) or p_yield is null or p_yield<=0 or p_yield>1000 or p_yield<>round(p_yield,3) then raise exception 'الصنف أو مقدار الوصفة غير صالح'; end if;
 select * into recipe from sweetstation.recipes where id=p_recipe for share;
 if not found or recipe.revision is distinct from p_revision then raise exception 'الوصفة اتغيرت، حدّث الصفحة'; end if;
 if p_material_ids is null or cardinality(p_material_ids)<>jsonb_array_length(recipe.ingredients) then raise exception 'اربط كل مكوّن بخامة'; end if;
 for part in select value from jsonb_array_elements(recipe.ingredients) loop
  n:=n+1;select * into material from sweetstation.inventory_materials where id=p_material_ids[n];
  if not found or material.unit<>btrim(part->>'unit') then raise exception 'وحدة الخامة لازم تطابق وحدة مكوّن الوصفة'; end if;
 end loop;
 perform pg_advisory_xact_lock(hashtextextended('inventory-map-'||p_index::text,0));
 select * into before_map from sweetstation.inventory_product_recipes where item_index=p_index for update;
 if (found and before_map.revision is distinct from p_mapping_revision) or (not found and p_mapping_revision is not null) then raise exception 'الربط اتغير؛ حدّث الصفحة'; end if;
 insert into sweetstation.inventory_product_recipes(item_index,recipe_id,recipe_revision,yield_per_item,material_ids) values(p_index,p_recipe,p_revision,p_yield,p_material_ids)
 on conflict(item_index) do update set recipe_id=excluded.recipe_id,recipe_revision=excluded.recipe_revision,yield_per_item=excluded.yield_per_item,material_ids=excluded.material_ids,revision=sweetstation.inventory_product_recipes.revision+1 returning * into after_map;
 insert into sweetstation.inventory_config_audit(action,before_value,after_value,staff_id) values('map_recipe',case when before_map.item_index is null then null else to_jsonb(before_map) end,to_jsonb(after_map),auth.uid());
 return true;
end $$;
create function public.ss_inventory_activate() returns timestamptz language plpgsql security definer set search_path='' as $$
declare activated timestamptz; missing text;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 select active_since into activated from sweetstation.inventory_settings where singleton for update;
 if activated is not null then return activated; end if;
 select string_agg(display_name,', ' order by item_index) into missing from sweetstation.menu where available and price_confirmed and not sweetstation.inventory_mapping_valid(item_index);
 if missing is not null then raise exception 'اربط وصفات الأصناف المتاحة قبل التفعيل: %',missing; end if;
 activated:=clock_timestamp();update sweetstation.inventory_settings set active_since=activated where singleton;insert into sweetstation.inventory_config_audit(action,after_value,staff_id) values('activate',jsonb_build_object('active_since',activated),auth.uid());return activated;
end $$;

create function public.ss_inventory_resolve_review(p_order_id uuid,p_revision integer,p_reason text) returns boolean language plpgsql security definer set search_path='' as $$
declare c sweetstation.inventory_consumptions%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if length(btrim(coalesce(p_reason,''))) not between 3 and 200 then raise exception 'اكتب ملاحظة للمراجعة'; end if;
 select * into c from sweetstation.inventory_consumptions where order_id=p_order_id for update;
 if not found or c.review_revision is distinct from p_revision or c.reviewed_revision>=c.review_revision then raise exception 'المراجعة اتغيرت أو تم إنهاؤها؛ حدّث الصفحة'; end if;
 insert into sweetstation.inventory_review_audit(order_id,revision,reason,staff_id) values(c.order_id,c.review_revision,btrim(p_reason),auth.uid());
 update sweetstation.inventory_consumptions set reviewed_revision=c.review_revision where order_id=c.order_id;
 return true;
end $$;

create function public.ss_inventory_pause(p_reason text) returns boolean language plpgsql security definer set search_path='' as $$
declare current_since timestamptz;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if length(btrim(coalesce(p_reason,''))) not between 3 and 200 then raise exception 'اكتب سبب إيقاف الخصم'; end if;
 select active_since into current_since from sweetstation.inventory_settings where singleton for update;
 if current_since is null then return true; end if;
 update sweetstation.inventory_settings set active_since=null where singleton;
 insert into sweetstation.inventory_config_audit(action,before_value,after_value,staff_id) values('pause',jsonb_build_object('active_since',current_since),jsonb_build_object('reason',btrim(p_reason)),auth.uid());
 return true;
end $$;

-- Atomic posting; the immutable consumption record prevents double deduction on
-- repeated status changes. Cancelling a prepared order never reverses it.
create function sweetstation.inventory_order_update() returns trigger language plpgsql security definer set search_path='' as $$
declare cutoff timestamptz; item jsonb; part jsonb; mapping sweetstation.inventory_product_recipes%rowtype; recipe sweetstation.recipes%rowtype; n integer; qty numeric; contribution numeric; amounts jsonb:='{}'::jsonb; material_id uuid; pair record; index_no integer; old_quantities jsonb; new_quantities jsonb;
begin
 if exists(select 1 from sweetstation.inventory_consumptions where order_id=old.id) then
  -- Keep the original consumption; flag changed quantities for manual review.
  select coalesce(jsonb_agg(jsonb_build_array(x->>'index',x->>'quantity') order by (x->>'index')::integer),'[]'::jsonb) into old_quantities from jsonb_array_elements(old.items) x;
  select coalesce(jsonb_agg(jsonb_build_array(x->>'index',x->>'quantity') order by (x->>'index')::integer),'[]'::jsonb) into new_quantities from jsonb_array_elements(new.items) x;
  if old_quantities is distinct from new_quantities then update sweetstation.inventory_consumptions set latest_items=new.items,review_revision=review_revision+1 where order_id=old.id; end if;
  return new;
 end if;
 select active_since into cutoff from sweetstation.inventory_settings where singleton for share;
 if cutoff is null or old.created_at<cutoff then return new; end if;
 if new.order_status in ('جاهز','تم التسليم') then raise exception 'حوّل الطلب إلى قيد التحضير أولًا لتسجيل استهلاك المخزن'; end if;
 if new.order_status<>'قيد التحضير' then return new; end if;
 for item in select value from jsonb_array_elements(new.items) loop
  if coalesce(item->>'index','') !~ '^([0-9]|10)$' or coalesce(item->>'quantity','') !~ '^[0-9]{1,2}$' then raise exception 'أصناف الطلب غير صالحة'; end if;
  index_no:=(item->>'index')::integer;qty:=(item->>'quantity')::numeric;
  if qty<1 or qty>50 then raise exception 'كمية الطلب غير صالحة'; end if;
  select * into mapping from sweetstation.inventory_product_recipes where item_index=index_no for share;
  if not found then raise exception 'اربط وصفة الصنف % بالمخزن قبل التحضير',index_no; end if;
  select * into recipe from sweetstation.recipes where id=mapping.recipe_id for share;
  if not found or not sweetstation.inventory_mapping_valid(index_no) then raise exception 'راجع ربط وصفة الصنف % بالمخزن؛ الوصفة تغيرت أو الربط ناقص',index_no; end if;
  n:=0;
  for part in select value from jsonb_array_elements(recipe.ingredients) loop
   n:=n+1;material_id:=mapping.material_ids[n];
   contribution:=round((part->>'amount')::numeric * qty * mapping.yield_per_item / recipe.base_yield,6);
   if contribution<=0 then raise exception 'كمية المكوّن صغيرة جدًا لتسجيلها؛ راجع الوصفة'; end if;
   amounts:=jsonb_set(amounts,array[material_id::text],to_jsonb(coalesce((amounts->>material_id::text)::numeric,0)+contribution),true);
  end loop;
 end loop;
 if amounts='{}'::jsonb then raise exception 'لا توجد مكونات مسجلة للطلب'; end if;
 insert into sweetstation.inventory_consumptions(order_id,order_number,items_snapshot,staff_id) values(new.id,new.order_number,new.items,auth.uid());
 -- Consistent lock order avoids deadlocks for orders sharing multiple materials.
 for pair in select key,value from jsonb_each_text(amounts) order by key loop
  update sweetstation.inventory_materials set balance=balance-(pair.value)::numeric where id=pair.key::uuid;
  if not found then raise exception 'خامة المخزن غير موجودة'; end if;
  insert into sweetstation.inventory_movements(material_id,amount,kind,order_id,staff_id) values(pair.key::uuid,-(pair.value)::numeric,'consumption',new.id,auth.uid());
 end loop;
 return new;
end $$;
create trigger ss_inventory_order_update before update of order_status,items on sweetstation.orders for each row execute function sweetstation.inventory_order_update();
revoke all on function sweetstation.inventory_mapping_valid(integer),sweetstation.inventory_order_update() from public,anon,authenticated;
revoke all on function public.ss_inventory_data(),public.ss_inventory_create_material(text,text),public.ss_inventory_create_package(text,uuid,numeric),public.ss_inventory_update_package(text,integer,uuid,numeric),public.ss_inventory_receive(uuid,text,numeric,integer),public.ss_inventory_adjust(uuid,uuid,numeric,text),public.ss_inventory_map_recipe(integer,uuid,integer,numeric,uuid[],integer),public.ss_inventory_resolve_review(uuid,integer,text),public.ss_inventory_pause(text),public.ss_inventory_activate() from public,anon;
grant execute on function public.ss_inventory_data(),public.ss_inventory_create_material(text,text),public.ss_inventory_create_package(text,uuid,numeric),public.ss_inventory_update_package(text,integer,uuid,numeric),public.ss_inventory_receive(uuid,text,numeric,integer),public.ss_inventory_adjust(uuid,uuid,numeric,text),public.ss_inventory_map_recipe(integer,uuid,integer,numeric,uuid[],integer),public.ss_inventory_resolve_review(uuid,integer,text),public.ss_inventory_pause(text),public.ss_inventory_activate() to authenticated;
