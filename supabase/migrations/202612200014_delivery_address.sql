-- Apply stronger address validation to newly created delivery orders only.
-- Identical retries of older orders still return the original receipt.
create or replace function sweetstation.valid_delivery_address(value text) returns boolean
language sql immutable set search_path = '' as $$
 select case when value is null then false else
   char_length(btrim(value)) >= 10
   and cardinality(regexp_split_to_array(btrim(value),'[[:space:]]+')) >= 2
   and char_length(regexp_replace(value,'[^[:alnum:]]','','g')) >= 6
 end;
$$;
revoke all on function sweetstation.valid_delivery_address(text) from public,anon,authenticated;
do $migration$
declare src text; needle text := 'for i in 0..10 loop'; first_pos integer; second_pos integer; guard text;
begin
 src:=pg_get_functiondef('public.ss_create_order(uuid,jsonb)'::regprocedure);
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>2 then raise exception 'Unexpected create order version'; end if;
 first_pos:=position(needle in src);
 second_pos:=first_pos+length(needle)+position(needle in substring(src from first_pos+length(needle)))-1;
 guard:='if v_way=''توصيل'' and not sweetstation.valid_delivery_address(v_address) then raise exception ''اكتب عنوانًا واضحًا من 10 حروف على الأقل، يشمل المنطقة والشارع ورقم المبنى إن وُجد.''; end if; ';
 execute substring(src from 1 for second_pos-1)||guard||substring(src from second_pos);
end $migration$;
