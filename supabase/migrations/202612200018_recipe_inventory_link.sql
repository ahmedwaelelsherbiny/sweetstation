-- Recipe ingredients can reference inventory directly. Existing unlinked recipes
-- and mappings remain valid; historical stock movements are never rewritten.
create function public.ss_recipe_inventory_context() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 return jsonb_build_object('materials',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'unit',m.unit,'balance',m.balance) order by m.name,m.id) from sweetstation.inventory_materials m),'[]'::jsonb),'mappings',coalesce((select jsonb_agg(jsonb_build_object('item_index',x.item_index,'recipe_id',x.recipe_id,'recipe_revision',x.recipe_revision,'material_ids',x.material_ids) order by x.item_index) from sweetstation.inventory_product_recipes x),'[]'::jsonb));
end $$;
revoke all on function public.ss_recipe_inventory_context() from public,anon;
grant execute on function public.ss_recipe_inventory_context() to authenticated;

create function sweetstation.validate_recipe_inventory_links() returns trigger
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
 if linked>0 and linked<>total then raise exception 'اربط كل مكونات الوصفة بالمخزن أو اتركها كلها بدون ربط'; end if;
 return new;
end $$;
create trigger ss_validate_recipe_inventory_links before insert or update of ingredients on sweetstation.recipes for each row execute function sweetstation.validate_recipe_inventory_links();

create function sweetstation.recipe_inventory_mapping_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipe sweetstation.recipes%rowtype; part jsonb; i integer:=0;
begin
 select * into recipe from sweetstation.recipes where id=new.recipe_id;
 if not found then raise exception 'الوصفة غير موجودة'; end if;
 for part in select value from jsonb_array_elements(recipe.ingredients) loop
  i:=i+1;
  if part ? 'material_id' and (part->>'material_id')::uuid is distinct from new.material_ids[i] then raise exception 'المكوّن مرتبط بخامة مختلفة في الوصفة؛ عدّل الوصفة أولًا'; end if;
 end loop;
 return new;
end $$;
create trigger ss_recipe_inventory_mapping_guard before insert or update on sweetstation.inventory_product_recipes for each row execute function sweetstation.recipe_inventory_mapping_guard();

create function sweetstation.sync_recipe_inventory_mappings() returns trigger
language plpgsql security definer set search_path='' as $$
declare part jsonb; linked integer:=0; total integer:=0; ids uuid[]:='{}'; same_identity boolean; mapping sweetstation.inventory_product_recipes%rowtype; updated sweetstation.inventory_product_recipes%rowtype;
begin
 for part in select value from jsonb_array_elements(new.ingredients) loop
  total:=total+1;
  if part ? 'material_id' then linked:=linked+1; ids:=array_append(ids,(part->>'material_id')::uuid); end if;
 end loop;
 -- Compare the ordered ingredient names and units only. Quantities and yield
 -- may change, but a legacy link must not follow a renamed/reordered ingredient.
 select (select jsonb_agg(jsonb_build_array(x->>'name',x->>'unit') order by ord) from jsonb_array_elements(old.ingredients) with ordinality as a(x,ord)) is not distinct from
        (select jsonb_agg(jsonb_build_array(x->>'name',x->>'unit') order by ord) from jsonb_array_elements(new.ingredients) with ordinality as b(x,ord)) into same_identity;
 for mapping in select * from sweetstation.inventory_product_recipes where recipe_id=new.id order by item_index for update loop
  if linked=total and total>0 then
   update sweetstation.inventory_product_recipes set material_ids=ids,recipe_revision=new.revision,revision=revision+1 where item_index=mapping.item_index returning * into updated;
  elsif linked=0 and same_identity and mapping.recipe_revision=old.revision and not exists(select 1 from jsonb_array_elements(old.ingredients) x where x ? 'material_id') then
   update sweetstation.inventory_product_recipes set recipe_revision=new.revision,revision=revision+1 where item_index=mapping.item_index returning * into updated;
  else
   continue;
  end if;
  insert into sweetstation.inventory_config_audit(action,before_value,after_value,staff_id) values('sync_recipe',to_jsonb(mapping),to_jsonb(updated),auth.uid());
 end loop;
 return new;
end $$;
create trigger ss_sync_recipe_inventory_mappings after update on sweetstation.recipes for each row execute function sweetstation.sync_recipe_inventory_mappings();
revoke all on function sweetstation.validate_recipe_inventory_links(),sweetstation.recipe_inventory_mapping_guard(),sweetstation.sync_recipe_inventory_mappings() from public,anon,authenticated;
