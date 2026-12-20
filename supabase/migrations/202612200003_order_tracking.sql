-- A random order UUID is a bearer capability: anyone with it can see this limited status.
-- Never return phone, name, address, notes, items or payment details from this endpoint.
create or replace function public.ss_track_order(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('status', o.order_status, 'created_at', o.created_at)
  from sweetstation.orders o where o.id = p_id;
$$;
revoke all on function public.ss_track_order(uuid) from public;
grant execute on function public.ss_track_order(uuid) to anon, authenticated;
