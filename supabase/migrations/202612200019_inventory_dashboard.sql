-- Reorder levels are optional and use each material's existing base unit.
alter table sweetstation.inventory_materials add column reorder_level numeric(22,6) check (reorder_level >= 0 and reorder_level <= 1000000000);
create function public.ss_inventory_set_reorder_level(p_material uuid, p_level numeric, p_previous numeric) returns void
language plpgsql security definer set search_path='' as $$
declare before_row sweetstation.inventory_materials%rowtype; after_row sweetstation.inventory_materials%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_level is not null and (p_level < 0 or p_level > 1000000000 or p_level <> round(p_level,6) or p_level::text in ('NaN','Infinity','-Infinity')) then raise exception 'حد التنبيه غير صالح'; end if;
 select * into before_row from sweetstation.inventory_materials where id=p_material for update;
 if not found then raise exception 'الخامة غير موجودة'; end if;
 if before_row.reorder_level is distinct from p_previous then raise exception 'حد التنبيه اتغير؛ حدّث الصفحة وحاول تاني'; end if;
 update sweetstation.inventory_materials set reorder_level=p_level where id=p_material returning * into after_row;
 insert into sweetstation.inventory_config_audit(action,before_value,after_value,staff_id) values ('reorder_level',to_jsonb(before_row),to_jsonb(after_row),auth.uid());
end $$;
revoke all on function public.ss_inventory_set_reorder_level(uuid,numeric,numeric) from public,anon;
grant execute on function public.ss_inventory_set_reorder_level(uuid,numeric,numeric) to authenticated;
