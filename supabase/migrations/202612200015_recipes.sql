-- Internal recipe data belongs to staff. Ingredients and amounts are not inventory.
create table sweetstation.recipes (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 base_yield numeric(10,3) not null,
 ingredients jsonb not null,
 revision integer not null default 0,
 updated_at timestamptz not null default now()
);
alter table sweetstation.recipes enable row level security;
revoke all on sweetstation.recipes from public,anon,authenticated;
create table sweetstation.recipe_audit (
 id bigint generated always as identity primary key,
 recipe_id uuid not null,
 staff_id uuid not null,
 action text not null,
 before_value jsonb,
 after_value jsonb,
 changed_at timestamptz not null default now()
);
alter table sweetstation.recipe_audit enable row level security;
revoke all on sweetstation.recipe_audit from public,anon,authenticated;
create or replace function public.ss_recipes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 return coalesce((select jsonb_agg(to_jsonb(r) order by r.name,r.id) from sweetstation.recipes r),'[]'::jsonb);
end $$;
revoke all on function public.ss_recipes() from public,anon;
grant execute on function public.ss_recipes() to authenticated;
create or replace function public.ss_save_recipe(p_id uuid,p_revision integer,p_name text,p_base_yield numeric,p_ingredients jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare old_row sweetstation.recipes%rowtype; new_row sweetstation.recipes%rowtype; part jsonb; amount numeric;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if length(btrim(coalesce(p_name,''))) not between 1 and 100 or p_base_yield is null or p_base_yield < 0.01 or p_base_yield > 1000 or p_base_yield <> round(p_base_yield,3)
   or jsonb_typeof(p_ingredients) is distinct from 'array' then raise exception 'بيانات الوصفة غير صالحة'; end if;
 if jsonb_array_length(p_ingredients) not between 1 and 50 or length(p_ingredients::text)>20000 then raise exception 'أضف من 1 إلى 50 مكوّنًا'; end if;
 for part in select value from jsonb_array_elements(p_ingredients) loop
  if jsonb_typeof(part) is distinct from 'object' or jsonb_typeof(part->'name') is distinct from 'string' or length(btrim(coalesce(part->>'name',''))) not between 1 and 100
    or jsonb_typeof(part->'unit') is distinct from 'string' or length(btrim(coalesce(part->>'unit',''))) not between 1 and 30
    or jsonb_typeof(part->'amount') is distinct from 'number' or coalesce(part->>'amount','') !~ '^[0-9]{1,5}(\.[0-9]{1,3})?$'
    then raise exception 'بيانات المكونات غير صالحة'; end if;
  amount:=(part->>'amount')::numeric;
  if amount < 0.001 or amount > 10000 then raise exception 'كمية المكوّن غير صالحة'; end if;
 end loop;
 if p_id is null then
  if p_revision is not null then raise exception 'إصدار الوصفة غير صالح'; end if;
  insert into sweetstation.recipes(name,base_yield,ingredients) values(btrim(p_name),p_base_yield,p_ingredients) returning * into new_row;
 else
  select * into old_row from sweetstation.recipes where id=p_id for update;
  if not found or old_row.revision is distinct from p_revision then raise exception 'الوصفة اتغيرت أو اتحذفت؛ حدّث الصفحة'; end if;
  update sweetstation.recipes set name=btrim(p_name),base_yield=p_base_yield,ingredients=p_ingredients,revision=revision+1,updated_at=now() where id=p_id returning * into new_row;
 end if;
 insert into sweetstation.recipe_audit(recipe_id,staff_id,action,before_value,after_value) values(new_row.id,auth.uid(),case when p_id is null then 'create' else 'update' end,case when p_id is null then null else to_jsonb(old_row) end,to_jsonb(new_row));
 return to_jsonb(new_row);
end $$;
revoke all on function public.ss_save_recipe(uuid,integer,text,numeric,jsonb) from public,anon;
grant execute on function public.ss_save_recipe(uuid,integer,text,numeric,jsonb) to authenticated;
create or replace function public.ss_delete_recipe(p_id uuid,p_revision integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare old_row sweetstation.recipes%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 select * into old_row from sweetstation.recipes where id=p_id for update;
 if not found or old_row.revision is distinct from p_revision then raise exception 'الوصفة اتغيرت أو اتحذفت؛ حدّث الصفحة'; end if;
 insert into sweetstation.recipe_audit(recipe_id,staff_id,action,before_value) values(old_row.id,auth.uid(),'delete',to_jsonb(old_row));
 delete from sweetstation.recipes where id=p_id;
 return true;
end $$;
revoke all on function public.ss_delete_recipe(uuid,integer) from public,anon;
grant execute on function public.ss_delete_recipe(uuid,integer) to authenticated;
