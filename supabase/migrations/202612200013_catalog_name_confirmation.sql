-- Reject newly submitted carts with stale item names, even when prices match.
-- Identical retries still return the original receipt before reaching this check.
do $migration$
declare src text; needle text := 'if not found then raise exception ''منتج غير متاح''; end if;';
begin
 src:=pg_get_functiondef('public.ss_create_order(uuid,jsonb)'::regprocedure);
 if position(needle in src)=0 then raise exception 'Unexpected create order availability check'; end if;
 execute replace(src,needle,needle || $patch$
    if p_payload ? 'expectedNames' then
      if jsonb_typeof(p_payload->'expectedNames') is distinct from 'array' or jsonb_array_length(p_payload->'expectedNames') <> 11 then raise exception 'المنيو اتغير، حدّث الصفحة وراجع السلة'; end if;
      if jsonb_typeof(p_payload->'expectedNames'->i) is distinct from 'string' or p_payload->'expectedNames'->>i is distinct from v_item.display_name then raise exception 'المنيو اتغير، حدّث الصفحة وراجع السلة'; end if;
    end if;$patch$);
end $migration$;
