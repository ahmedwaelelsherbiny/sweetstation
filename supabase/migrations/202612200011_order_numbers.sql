-- Public-facing order numbers are labels only, never tracking credentials.
-- Private UUIDs remain the sole bearer capability for tracking and RPC updates.
create sequence sweetstation.order_number_seq as integer minvalue 100000 maxvalue 999999 start with 100000 no cycle;
alter table sweetstation.orders add column order_number integer;
with numbered as (select id, nextval('sweetstation.order_number_seq'::regclass) as number from sweetstation.orders order by created_at,id)
update sweetstation.orders o set order_number=n.number from numbered n where o.id=n.id;
alter table sweetstation.orders alter column order_number set default nextval('sweetstation.order_number_seq'::regclass);
alter table sweetstation.orders alter column order_number set not null;
alter table sweetstation.orders add constraint orders_order_number_unique unique (order_number);
alter table sweetstation.orders add constraint orders_order_number_range check (order_number between 100000 and 999999);
revoke all on sequence sweetstation.order_number_seq from public, anon, authenticated;
-- Preserve all validation, idempotency and existing privileges while returning
-- the same number on both first submission and an identical retry.
do $migration$
declare src text; needle text := '''id'',v_existing.id,''subtotal'',v_existing.subtotal';
begin
  src:=pg_get_functiondef('public.ss_create_order(uuid,jsonb)'::regprocedure);
  if (length(src)-length(replace(src,needle,'')))/length(needle)<>2 then raise exception 'Unexpected create order function version'; end if;
  execute replace(src,needle,'''id'',v_existing.id,''order_number'',v_existing.order_number,''subtotal'',v_existing.subtotal');
end $migration$;
create or replace function public.ss_track_order(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('status',o.order_status,'created_at',o.created_at,'order_number',o.order_number)
  from sweetstation.orders o where o.id=p_id;
$$;
revoke all on function public.ss_track_order(uuid) from public;
grant execute on function public.ss_track_order(uuid) to anon,authenticated;
