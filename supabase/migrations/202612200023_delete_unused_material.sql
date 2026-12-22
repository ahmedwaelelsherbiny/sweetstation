-- Deletion is limited to unused zero-balance materials. Historical movements,
-- packages and recipe mappings are never cascaded or rewritten.
create function public.ss_inventory_delete_material(p_material uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare material sweetstation.inventory_materials%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 -- Block concurrent recipe and product mapping writes while verifying JSON/array references.
 lock table sweetstation.recipes, sweetstation.inventory_product_recipes in share mode;
 select * into material from sweetstation.inventory_materials where id=p_material for update;
 if not found then raise exception 'الخامة غير موجودة؛ حدّث الصفحة'; end if;
 if material.balance<>0 then raise exception 'لا يمكن حذف خامة لها رصيد. راجع المخزن أولًا'; end if;
 if exists(select 1 from sweetstation.inventory_packages where material_id=p_material) then raise exception 'لا يمكن حذف خامة مرتبطة بعبوة باركود'; end if;
 if exists(select 1 from sweetstation.inventory_movements where material_id=p_material) then raise exception 'لا يمكن حذف خامة لها حركات مخزون؛ حفاظًا على السجل'; end if;
 if exists(select 1 from sweetstation.recipes r cross join lateral jsonb_array_elements(r.ingredients) part where part->>'material_id'=p_material::text) or exists(select 1 from sweetstation.inventory_product_recipes where p_material=any(material_ids)) then raise exception 'لا يمكن حذف خامة مرتبطة بوصفة أو منتج؛ أزل الربط أولًا'; end if;
 delete from sweetstation.inventory_materials where id=p_material;
 insert into sweetstation.inventory_config_audit(action,before_value,staff_id) values('delete_material',to_jsonb(material),auth.uid());
 return true;
end $$;
revoke all on function public.ss_inventory_delete_material(uuid) from public,anon;
grant execute on function public.ss_inventory_delete_material(uuid) to authenticated;
