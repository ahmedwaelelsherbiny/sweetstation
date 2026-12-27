-- Add the cheesecake flavours shown in the owner's reference image that are not
-- already in the live catalogue. Blueberry cheesecake already exists at indexes
-- 2 and 6 and is deliberately left unchanged. These are whole/family cakes at
-- the owner-requested price of 600 EGP; no individual slices are inferred.
-- Fixed indexes keep the storefront cart and the server-side catalogue guards
-- aligned. The guard prevents this migration from overwriting an existing row.
do $migration$
begin
  if exists (select 1 from sweetstation.menu where item_index between 11 and 17) then
    raise exception 'Cheesecake flavour indexes are already in use';
  end if;

  insert into sweetstation.menu(
    item_index,name,display_name,name_en,description_ar,description_en,
    price,category,available,image_path,revision,price_confirmed
  ) values
    (11,'تشيز كيك شوكولاتة - عائلي','تشيز كيك شوكولاتة - عائلي','Chocolate Cheesecake - Family','تشيز كيك بنكهة الشوكولاتة','Chocolate cheesecake',600,'تشيز كيك',true,null,1,true),
    (12,'تشيز كيك لوتوس - عائلي','تشيز كيك لوتوس - عائلي','Lotus Cheesecake - Family','تشيز كيك بنكهة اللوتوس','Lotus cheesecake',600,'تشيز كيك',true,null,1,true),
    (13,'تشيز كيك كيندر - عائلي','تشيز كيك كيندر - عائلي','Kinder Cheesecake - Family','تشيز كيك بنكهة الكيندر','Kinder cheesecake',600,'تشيز كيك',true,null,1,true),
    (14,'تشيز كيك سنكرز - عائلي','تشيز كيك سنكرز - عائلي','Snickers Cheesecake - Family','تشيز كيك بنكهة السنكرز','Snickers cheesecake',600,'تشيز كيك',true,null,1,true),
    (15,'تشيز كيك فستق - عائلي','تشيز كيك فستق - عائلي','Pistachio Cheesecake - Family','تشيز كيك بنكهة الفستق','Pistachio cheesecake',600,'تشيز كيك',true,null,1,true),
    (16,'تشيز كيك كراميل - عائلي','تشيز كيك كراميل - عائلي','Caramel Cheesecake - Family','تشيز كيك بنكهة الكراميل','Caramel cheesecake',600,'تشيز كيك',true,null,1,true),
    (17,'تشيز كيك فراولة - عائلي','تشيز كيك فراولة - عائلي','Strawberry Cheesecake - Family','تشيز كيك بنكهة الفراولة','Strawberry cheesecake',600,'تشيز كيك',true,null,1,true);
end $migration$;
