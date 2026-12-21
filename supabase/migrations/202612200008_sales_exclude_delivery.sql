-- Reporting is based on order creation date, not payment date.
-- All reported monetary values are product subtotals, excluding delivery. Confirmed payment is determined by staff; cancelled orders are excluded.
create or replace function public.ss_sales_report_v2(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare report jsonb;
begin
  if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 365 then
    raise exception 'اختر فترة صحيحة لا تزيد على ٣٦٦ يومًا';
  end if;
  with selected as (
    select * from sweetstation.orders
    where created_at >= (p_from::timestamp at time zone 'Africa/Cairo')
      and created_at < ((p_to + 1)::timestamp at time zone 'Africa/Cairo')
  ), daily as (
    select (created_at at time zone 'Africa/Cairo')::date as day,
      count(*) filter(where order_status <> 'ملغي') as orders,
      coalesce(sum(subtotal) filter(where order_status <> 'ملغي'),0) as ordered,
      coalesce(sum(subtotal) filter(where order_status <> 'ملغي' and payment_status = 'مدفوع'),0) as paid
    from selected group by 1
  ), methods as (
    select payment_method, count(*) as orders, coalesce(sum(subtotal),0) as paid
    from selected where order_status <> 'ملغي' and payment_status = 'مدفوع'
    group by payment_method
  )
  select pg_catalog.jsonb_build_object(
    'basis','items_subtotal_v1',
    'order_count',count(*) filter(where order_status <> 'ملغي'),
    'cancelled_count',count(*) filter(where order_status = 'ملغي'),
    'paid_count',count(*) filter(where order_status <> 'ملغي' and payment_status = 'مدفوع'),
    'pending_count',count(*) filter(where order_status <> 'ملغي' and payment_status <> 'مدفوع'),
    'ordered_total',coalesce(sum(subtotal) filter(where order_status <> 'ملغي'),0),
    'paid_total',coalesce(sum(subtotal) filter(where order_status <> 'ملغي' and payment_status = 'مدفوع'),0),
    'pending_total',coalesce(sum(subtotal) filter(where order_status <> 'ملغي' and payment_status <> 'مدفوع'),0),
    'daily',coalesce((select jsonb_agg(to_jsonb(d) order by d.day desc) from daily d),'[]'::jsonb),
    'methods',coalesce((select jsonb_agg(to_jsonb(m) order by m.payment_method) from methods m),'[]'::jsonb)
  ) into report from selected;
  return report;
end $$;
revoke all on function public.ss_sales_report_v2(date,date) from public, anon;
grant execute on function public.ss_sales_report_v2(date,date) to authenticated;
