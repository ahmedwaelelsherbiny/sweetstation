-- Keep old eight-slot carts working while introducing the three confirmed items.
alter table sweetstation.menu drop constraint menu_item_index_check;
alter table sweetstation.menu add constraint menu_item_index_check check (item_index between 0 and 10);
insert into sweetstation.menu(item_index,name,price,available) values
(8,'تورتة تيراميسو',600,true),(9,'حلوى بطبقات التيراميسو',600,true),(10,'تشكيلة ميني كوكيز',600,true)
on conflict (item_index) do update set name=excluded.name,price=excluded.price,available=excluded.available;
-- Preserve all existing validation, rate-limit triggers, privileges and idempotency.
-- Fail the entire transaction if the currently installed functions differ.
do $migration$
declare src text; updated text; needle text;
begin
  src:=pg_get_functiondef('public.ss_create_order(uuid,jsonb)'::regprocedure);
  needle:='jsonb_array_length(v_q)<>8 then raise exception ''السلة غير صالحة''; end if;';
  if position(needle in src)=0 or (length(src)-length(replace(src,'for i in 0..7 loop','')))/length('for i in 0..7 loop')<>2 then
    raise exception 'Unexpected order function version';
  end if;
  updated:=replace(src,needle,'jsonb_array_length(v_q) not in (8,11) then raise exception ''السلة غير صالحة''; end if; if jsonb_array_length(v_q)=8 then v_q:=v_q || ''[0,0,0]''::jsonb; end if;');
  updated:=replace(updated,'for i in 0..7 loop','for i in 0..10 loop');
  execute updated;
  src:=pg_get_functiondef('public.ss_edit_order_details(uuid,integer,text,text,text,jsonb)'::regprocedure);
  if position('jsonb_array_length(p_items) not between 1 and 8' in src)=0 or position('^[0-7]$' in src)=0 then
    raise exception 'Unexpected edit function version';
  end if;
  updated:=replace(src,'jsonb_array_length(p_items) not between 1 and 8','jsonb_array_length(p_items) not between 1 and 11');
  updated:=replace(updated,'^[0-7]$','^([0-9]|10)$');
  execute updated;
end $migration$;
