-- Apply only after prices, staffing and the order-volume guard have been reviewed.
grant execute on function public.ss_create_order(uuid,jsonb) to anon, authenticated;
