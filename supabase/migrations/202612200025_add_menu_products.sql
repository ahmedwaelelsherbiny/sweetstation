-- Staff add products and categories from the menu admin without a deploy.
-- Carts, price/name guards, and order editing follow the live catalogue length.
alter table sweetstation.menu add column category text;
update sweetstation.menu m set category=v.c from (values
 (0,'تيراميسو'),(1,'تيراميسو'),(2,'تشيز كيك'),(3,'كوكيز'),
 (4,'تيراميسو'),(5,'تيراميسو'),(6,'تشيز كيك'),(7,'كوكيز'),
 (8,'تيراميسو'),(9,'تيراميسو'),(10,'كب كيك')
) v(i,c) where m.item_index=v.i;
alter table sweetstation.menu alter column category set not null;
alter table sweetstation.menu drop constraint menu_item_index_check;
alter table sweetstation.menu add constraint menu_item_index_check check (item_index >= 0);

-- The public and staff reads expose the category so the storefront can build
-- its filter from live data and the admin can offer existing categories.
create or replace function public.ss_public_menu() returns jsonb
language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('item_index',item_index,'name_ar',display_name,'name_en',name_en,'description_ar',description_ar,'description_en',description_en,'price',price,'available',available,'image_path',image_path,'price_confirmed',price_confirmed,'category',category) order by item_index),'[]'::jsonb) from sweetstation.menu;
$$;
revoke all on function public.ss_public_menu() from public;
grant execute on function public.ss_public_menu() to anon,authenticated;

create or replace function public.ss_staff_menu() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('item_index',item_index,'name_ar',display_name,'name_en',name_en,'description_ar',description_ar,'description_en',description_en,'price',price,'available',available,'image_path',image_path,'revision',revision,'price_confirmed',price_confirmed,'category',category) order by item_index) from sweetstation.menu),'[]'::jsonb);
end $$;
revoke all on function public.ss_staff_menu() from public,anon;
grant execute on function public.ss_staff_menu() to authenticated;

-- Insert assigns the next index, keeps the audit trail, and treats the typed
-- price as confirmed because staff entered it directly.
create or replace function public.ss_insert_menu(p_name_ar text,p_name_en text,p_price integer,p_category text,p_description_ar text,p_description_en text,p_image_path text,p_available boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare new_index integer; added sweetstation.menu%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_price is null or p_price<0 or p_price>100000 or p_available is null
   or length(btrim(coalesce(p_name_ar,''))) not between 1 and 100
   or length(btrim(coalesce(p_name_en,''))) not between 1 and 100
   or length(btrim(coalesce(p_category,''))) not between 1 and 40
   or length(coalesce(p_description_ar,''))>500 or length(coalesce(p_description_en,''))>500
   or (p_image_path is not null and p_image_path !~ '^[0-9a-f-]{36}\.(jpg|png|webp)$') then raise exception 'بيانات المنتج غير صالحة'; end if;
 select coalesce(max(item_index),-1)+1 into new_index from sweetstation.menu;
 insert into sweetstation.menu(item_index,name,display_name,name_en,description_ar,description_en,price,category,available,image_path,revision,price_confirmed)
 values(new_index,btrim(p_name_ar),btrim(p_name_ar),btrim(p_name_en),coalesce(p_description_ar,''),coalesce(p_description_en,''),p_price,btrim(p_category),p_available,p_image_path,1,true)
 returning * into added;
 insert into sweetstation.menu_edit_audit(staff_id,item_index,before_value,after_value) values(auth.uid(),new_index,'{}'::jsonb,to_jsonb(added));
 return jsonb_build_object('item_index',added.item_index,'revision',added.revision);
end $$;
revoke all on function public.ss_insert_menu(text,text,integer,text,text,text,text,boolean) from public,anon;
grant execute on function public.ss_insert_menu(text,text,integer,text,text,text,text,boolean) to authenticated;

-- Carts may omit trailing zeroes but never exceed the live catalogue; the
-- price and name guards compare against the same live length.
do $migration$
declare src text; needle text;
begin
 src:=pg_get_functiondef('public.ss_create_order(uuid,jsonb)'::regprocedure);
 needle:='if jsonb_typeof(v_q) is distinct from ''array'' or jsonb_array_length(v_q) not in (8,11) then raise exception ''السلة غير صالحة''; end if; if jsonb_array_length(v_q)=8 then v_q:=v_q || ''[0,0,0]''::jsonb; end if;';
 if position(needle in src)=0 then raise exception 'Unexpected cart length check'; end if;
 src:=replace(src,needle,'if jsonb_typeof(v_q) is distinct from ''array'' or jsonb_array_length(v_q) > (select count(*) from sweetstation.menu) then raise exception ''السلة غير صالحة''; end if; while jsonb_array_length(v_q) < (select count(*) from sweetstation.menu) loop v_q := v_q || ''[0]''::jsonb; end loop;');
 needle:='for i in 0..10 loop';
 if position(needle in src)=0 then raise exception 'Unexpected catalogue loop'; end if;
 src:=replace(src,needle,'for i in 0..jsonb_array_length(v_q)-1 loop');
 needle:='jsonb_array_length(p_payload->''expectedNames'') <> 11';
 if position(needle in src)=0 then raise exception 'Unexpected expected names check'; end if;
 src:=replace(src,needle,'jsonb_array_length(p_payload->''expectedNames'') <> (select count(*) from sweetstation.menu)');
 needle:='jsonb_array_length(p_payload->''expectedPrices'') <> 11';
 if position(needle in src)=0 then raise exception 'Unexpected expected prices check'; end if;
 src:=replace(src,needle,'jsonb_array_length(p_payload->''expectedPrices'') <> (select count(*) from sweetstation.menu)');
 execute src;
end $migration$;

do $migration$
declare src text; needle text;
begin
 src:=pg_get_functiondef('public.ss_edit_order_details(uuid,integer,text,text,text,jsonb)'::regprocedure);
 needle:='jsonb_array_length(p_items) not between 1 and 11';
 if position(needle in src)=0 then raise exception 'Unexpected edit items check'; end if;
 src:=replace(src,needle,'jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > (select count(*) from sweetstation.menu)');
 needle:='coalesce(item->>''index'','''') !~ ''^([0-9]|10)$''';
 if position(needle in src)=0 then raise exception 'Unexpected edit index check'; end if;
 src:=replace(src,needle,'not (case when coalesce(item->>''index'','''') ~ ''^[0-9]{1,3}$'' then (item->>''index'')::integer < (select count(*) from sweetstation.menu) else false end)');
 execute src;
end $migration$;
