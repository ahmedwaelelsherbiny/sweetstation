-- Staff-only insights for the full date range, based on current order snapshots.
-- Product sales exclude delivery and include unpaid, non-cancelled orders.
create or replace function public.ss_sales_insights(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
  if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 then
    raise exception 'اختر فترة صحيحة لا تزيد على ٣٦٦ يومًا';
  end if;
  with selected as (
    select * from sweetstation.orders where order_status <> 'ملغي'
      and created_at >= (p_from::timestamp at time zone 'Africa/Cairo')
      and created_at < ((p_to+1)::timestamp at time zone 'Africa/Cairo')
  ), extracted as (
    select s.id, i.value->>'name' as name,
      case when i.value->>'index' ~ '^([0-9]|10)$' then (i.value->>'index')::integer end as item_index,
      case when i.value->>'quantity' ~ '^[0-9]{1,2}$' then (i.value->>'quantity')::integer end as qty,
      case when i.value->>'price' ~ '^[0-9]{1,6}$' then (i.value->>'price')::integer end as price
    from selected s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.items)='array' then s.items else '[]'::jsonb end) i(value)
  ), grouped as (
    select item_index, name, sum(qty) as units, count(distinct id) as order_count,
      sum(qty::bigint * price) as product_total
    from extracted where item_index is not null and name is not null and name<>'' and qty between 1 and 50 and price between 0 and 100000
    group by item_index,name
  ), top_items as (
    select * from grouped order by units desc,product_total desc,item_index,name limit 10
  )
  select jsonb_build_object(
    'basis','product_insights_v1',
    'average_order_value',coalesce(round(avg(subtotal),2),0),
    'delivered_count',count(*) filter(where order_status='تم التسليم'),
    'delivery_count',count(*) filter(where fulfillment='توصيل'),
    'pickup_count',count(*) filter(where fulfillment='استلام'),
    'units_sold',coalesce((select sum(units) from grouped),0),
    'top_products',coalesce((select jsonb_agg(to_jsonb(t) order by t.units desc,t.product_total desc,t.item_index,t.name) from top_items t),'[]'::jsonb)
  ) into result from selected;
  return result;
end $$;
revoke all on function public.ss_sales_insights(date,date) from public, anon;
grant execute on function public.ss_sales_insights(date,date) to authenticated;
