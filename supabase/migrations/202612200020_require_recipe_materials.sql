-- Existing recipes remain untouched. Any new or edited recipe must have explicit inventory materials.
create or replace function sweetstation.validate_recipe_inventory_links() returns trigger
language plpgsql security definer set search_path='' as $$
declare part jsonb; linked integer:=0; total integer:=0; mid uuid; material sweetstation.inventory_materials%rowtype;
begin
 if jsonb_typeof(new.ingredients) is distinct from 'array' then raise exception 'بيانات المكونات غير صالحة'; end if;
 for part in select value from jsonb_array_elements(new.ingredients) loop
  total:=total+1;
  if part ? 'material_id' then
   linked:=linked+1;
   if jsonb_typeof(part->'material_id') is distinct from 'string' or coalesce(part->>'material_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'خامة المخزن غير صالحة'; end if;
   mid:=(part->>'material_id')::uuid;
   select * into material from sweetstation.inventory_materials where id=mid;
   if not found or material.unit<>btrim(part->>'unit') or material.name<>btrim(part->>'name') then raise exception 'الخامة أو وحدتها اتغيرت؛ حدّث الوصفة'; end if;
  end if;
 end loop;
 if linked<>total or total=0 then raise exception 'اختار خامة مسجلة لكل مكوّن قبل حفظ الوصفة'; end if;
 return new;
end $$;
