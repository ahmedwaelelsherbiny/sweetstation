-- Menu data and photos are public; editing and uploading require staff authorization.
alter table sweetstation.menu add column display_name text;
alter table sweetstation.menu add column name_en text;
alter table sweetstation.menu add column description_ar text;
alter table sweetstation.menu add column description_en text;
alter table sweetstation.menu add column image_path text;
alter table sweetstation.menu add column revision integer not null default 0;
alter table sweetstation.menu add column price_confirmed boolean not null default true;
update sweetstation.menu set price_confirmed=false where item_index=5;
update sweetstation.menu m set display_name=v.ar, name_en=v.en from (values
 (0,'تيراميسو كلاسيك - عائلي','Classic Tiramisu - Family'),
 (1,'ليوبارد تيراميسو - عائلي','Leopard Tiramisu - Family'),
 (2,'تشيز كيك بلوبيري - عائلي','Blueberry Cheesecake - Family'),
 (3,'كوكي باي بالشوكولاتة - عائلي','Chocolate Cookie Pie - Family'),
 (4,'تيراميسو كلاسيك - فردي','Classic Tiramisu - Individual'),
 (5,'ليوبارد تيراميسو - فردي','Leopard Tiramisu - Individual'),
 (6,'تشيز كيك بلوبيري - فردي','Blueberry Cheesecake - Individual'),
 (7,'كوكي باي بالشوكولاتة - فردي','Chocolate Cookie Pie - Individual'),
 (8,'تورتة تيراميسو','Tiramisu Cake'),
 (9,'حلوى بطبقات التيراميسو','Tiramisu Layered Dessert'),
 (10,'تشكيلة ميني كوكيز','Mini Cookies Assortment')
) v(i,ar,en) where m.item_index=v.i;
update sweetstation.menu m set description_ar=v.ar,description_en=v.en from (values
 (0,'طبقات بسكويت بالقهوة وكريمة وكاكاو','Coffee-soaked biscuit, cream and cocoa'),
 (1,'تيراميسو برسمة ليوبارد من الكاكاو','Tiramisu with a cocoa leopard print'),
 (2,'قاعدة بسكويت وكريمة جبنة وصوص بلوبيري','Biscuit base, cream cheese and blueberry sauce'),
 (3,'كوكي دهبية بنقط شوكولاتة','Golden cookie with chocolate drops'),
 (4,'طبقات بسكويت بالقهوة وكريمة وكاكاو','Coffee-soaked biscuit, cream and cocoa'),
 (5,'تيراميسو برسمة ليوبارد من الكاكاو','Tiramisu with a cocoa leopard print'),
 (6,'قاعدة بسكويت وكريمة جبنة وصوص بلوبيري','Biscuit base, cream cheese and blueberry sauce'),
 (7,'كوكي دهبية بنقط شوكولاتة','Golden cookie with chocolate drops'),
 (8,'تورتة تيراميسو','Tiramisu Cake'),
 (9,'حلوى بطبقات التيراميسو','Tiramisu Layered Dessert'),
 (10,'تشكيلة من الميني كوكيز بنكهات متنوعة','Assorted mini cookies in a variety of flavors')
) v(i,ar,en) where m.item_index=v.i;
alter table sweetstation.menu alter column display_name set not null;
alter table sweetstation.menu alter column name_en set not null;

create table sweetstation.menu_edit_audit (
 id bigint generated always as identity primary key,
 edited_at timestamptz not null default now(),
 staff_id uuid not null,
 item_index smallint not null,
 before_value jsonb not null,
 after_value jsonb not null
);
alter table sweetstation.menu_edit_audit enable row level security;
revoke all on sweetstation.menu_edit_audit from public,anon,authenticated;

create or replace function public.ss_public_menu() returns jsonb
language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('item_index',item_index,'name_ar',display_name,'name_en',name_en,'description_ar',description_ar,'description_en',description_en,'price',price,'available',available,'image_path',image_path,'price_confirmed',price_confirmed) order by item_index),'[]'::jsonb) from sweetstation.menu;
$$;
revoke all on function public.ss_public_menu() from public;
grant execute on function public.ss_public_menu() to anon,authenticated;

create or replace function public.ss_staff_menu() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('item_index',item_index,'name_ar',display_name,'name_en',name_en,'description_ar',description_ar,'description_en',description_en,'price',price,'available',available,'image_path',image_path,'revision',revision,'price_confirmed',price_confirmed) order by item_index) from sweetstation.menu),'[]'::jsonb);
end $$;
revoke all on function public.ss_staff_menu() from public,anon;
grant execute on function public.ss_staff_menu() to authenticated;

create or replace function public.ss_update_menu(p_index integer,p_revision integer,p_name_ar text,p_name_en text,p_description_ar text,p_description_en text,p_price integer,p_available boolean,p_image_path text,p_confirm_price boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare before_row sweetstation.menu%rowtype; after_row sweetstation.menu%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_index is null or p_revision is null or p_available is null or p_price is null or p_price<0 or p_price>100000
   or length(btrim(coalesce(p_name_ar,''))) not between 1 and 100 or length(btrim(coalesce(p_name_en,''))) not between 1 and 100
   or length(coalesce(p_description_ar,''))>500 or length(coalesce(p_description_en,''))>500
   or (p_image_path is not null and p_image_path !~ '^[0-9a-f-]{36}\.(jpg|png|webp)$') then raise exception 'بيانات المنتج غير صالحة'; end if;
 select * into before_row from sweetstation.menu where item_index=p_index for update;
 if not found or before_row.revision<>p_revision then raise exception 'المنتج اتغير، حدّث الصفحة وحاول تاني'; end if;
 if p_available and not before_row.price_confirmed and p_confirm_price is distinct from true then raise exception 'أكد سعر المنتج قبل تفعيله'; end if;
 update sweetstation.menu set name=btrim(p_name_ar),display_name=btrim(p_name_ar),name_en=btrim(p_name_en),
   description_ar=btrim(coalesce(p_description_ar,'')),description_en=btrim(coalesce(p_description_en,'')),
   price=p_price,available=p_available,image_path=p_image_path,price_confirmed=before_row.price_confirmed or coalesce(p_confirm_price,false),revision=revision+1
 where item_index=p_index returning * into after_row;
 insert into sweetstation.menu_edit_audit(staff_id,item_index,before_value,after_value) values(auth.uid(),p_index,to_jsonb(before_row),to_jsonb(after_row));
 return jsonb_build_object('revision',after_row.revision);
end $$;
revoke all on function public.ss_update_menu(integer,integer,text,text,text,text,integer,boolean,text,boolean) from public,anon;
grant execute on function public.ss_update_menu(integer,integer,text,text,text,text,integer,boolean,text,boolean) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('menu-images','menu-images',true,2097152,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "Staff upload menu images" on storage.objects for insert to authenticated
with check (bucket_id='menu-images' and public.ss_is_staff() and name ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$');
-- Serialize catalogue changes with a checkout that has already validated an item.
do $migration$
declare src text; needle text := 'select * into v_item from sweetstation.menu where item_index=i and available=true;';
begin
 src:=pg_get_functiondef('public.ss_create_order(uuid,jsonb)'::regprocedure);
 if position(needle in src)=0 then raise exception 'Unexpected create order menu lookup'; end if;
 execute replace(src,needle,'select * into v_item from sweetstation.menu where item_index=i and available=true for share;');
end $migration$;
-- When an old order is edited, keep its original product name snapshot.
-- Newly added lines use the current catalogue name.
do $migration$
declare src text; needle text := '''name'',menu_row.name,''quantity'',qty';
begin
 src:=pg_get_functiondef('public.ss_edit_order_details(uuid,integer,text,text,text,jsonb)'::regprocedure);
 if position(needle in src)=0 then raise exception 'Unexpected edit order item builder'; end if;
 execute replace(src,needle,'''name'',coalesce((select v->>''name'' from jsonb_array_elements(old_order.items) as x(v) where v->>''index''=idx::text limit 1),menu_row.name),''quantity'',qty');
end $migration$;
-- New storefronts send per-item prices, preventing offsetting price changes
-- from silently passing the existing subtotal check. Older clients remain compatible.
do $migration$
declare src text; needle text := 'if not found then raise exception ''منتج غير متاح''; end if;';
begin
 src:=pg_get_functiondef('public.ss_create_order(uuid,jsonb)'::regprocedure);
 if position(needle in src)=0 then raise exception 'Unexpected create order availability check'; end if;
 execute replace(src,needle,needle || $patch$
    if p_payload ? 'expectedPrices' then
      if jsonb_typeof(p_payload->'expectedPrices') is distinct from 'array' or jsonb_array_length(p_payload->'expectedPrices') <> 11 then raise exception 'الأسعار غير صالحة، حدّث الصفحة'; end if;
      if coalesce(p_payload->'expectedPrices'->>i,'') !~ '^[0-9]{1,6}$' then raise exception 'الأسعار غير صالحة، حدّث الصفحة'; end if;
      if (p_payload->'expectedPrices'->>i)::integer <> v_item.price then raise exception 'الأسعار تغيرت؛ حدّث الصفحة وراجع السلة'; end if;
    end if;$patch$);
end $migration$;
