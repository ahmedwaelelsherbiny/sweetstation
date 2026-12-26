-- Customer-selected delivery date and Cairo-local appointment time.
-- NULL keeps orders created before this migration fully readable and retryable.
alter table sweetstation.orders add column delivery_date date;
alter table sweetstation.orders add column delivery_time time;
alter table sweetstation.orders add constraint orders_delivery_schedule_check check (
  (delivery_date is null and delivery_time is null)
  or (delivery_date is not null and delivery_time is not null
      and delivery_time >= time '12:00' and delivery_time <= time '24:00')
);

-- The explicit clock argument makes the boundary rules testable without changing
-- the database clock. The RPC passes pg_catalog.now(). Cairo noon is 12:00, not
-- midnight. 24:00 is the end-of-day midnight representation used by Postgres.
create or replace function sweetstation.validate_order_schedule(p_date date,p_time time,p_now timestamptz)
returns void language plpgsql stable set search_path TO '' as $$
declare v_today date; v_cutoff timestamptz;
begin
  if p_now is null then raise exception 'تعذر التحقق من وقت الحجز'; end if;
  if p_date is null or p_time is null then raise exception 'اختر تاريخ وساعة التسليم.'; end if;
  if p_time < time '12:00' or p_time > time '24:00' then
    raise exception 'اختر وقتًا بين 12:00 ظهرًا و12:00 منتصف الليل.';
  end if;
  v_today := (p_now at time zone 'Africa/Cairo')::date;
  if p_date < v_today then raise exception 'تاريخ التسليم لازم يكون اليوم أو بعده.'; end if;
  if p_date = v_today then
    v_cutoff := (p_date::timestamp + time '12:00') at time zone 'Africa/Cairo';
    if p_now >= v_cutoff then
      raise exception 'قفل الحجز في يوم التسليم بعد 12:00 ظهرًا بتوقيت القاهرة.';
    end if;
  end if;
end $$;
revoke all on function sweetstation.validate_order_schedule(date,time,timestamptz) from public,anon,authenticated;

-- Patch the installed function instead of replacing it with the older base
-- schema. All catalogue, payment, address, privilege and idempotency logic stays
-- intact. The guards fail the migration if the live function has changed.
do $migration$
declare src text; needle text;
begin
  src:=pg_get_functiondef('public.ss_create_order(uuid,jsonb)'::regprocedure);

  needle:=$n$v_item sweetstation.menu%rowtype; v_existing sweetstation.orders%rowtype; i integer;$n$;
  if position(needle in src)=0 then raise exception 'Unexpected create order declaration'; end if;
  src:=replace(src,needle,needle||' v_delivery_date date; v_delivery_time time; v_delivery_date_text text; v_delivery_time_text text;');

  needle:=$n$v_q:=p_payload->'q';$n$;
  if position(needle in src)=0 then raise exception 'Unexpected create order payload declaration'; end if;
  src:=replace(src,needle,needle||$patch$
  -- Both omitted fields represent a legacy request. New orders are required to
  -- provide them after the existing-order retry branch below.
  v_delivery_date_text:=btrim(coalesce(p_payload->>'deliveryDate',p_payload->>'delivery_date',p_payload->>'scheduleDate',''));
  v_delivery_time_text:=btrim(coalesce(p_payload->>'deliveryTime',p_payload->>'delivery_time',p_payload->>'scheduleTime',''));
  if v_delivery_date_text='' and v_delivery_time_text='' then
    v_delivery_date:=null; v_delivery_time:=null;
  else
    if v_delivery_date_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or v_delivery_time_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$|^24:00(:00)?$|^00:00(:00)?$' then
      raise exception 'تاريخ أو وقت التسليم غير صالح';
    end if;
    begin
      v_delivery_date:=v_delivery_date_text::date;
      -- 00:00 is accepted only as the customer's end-of-day midnight alias.
      if v_delivery_time_text in ('00:00','00:00:00','24:00','24:00:00') then
        v_delivery_time:=time '24:00';
      else
        v_delivery_time:=v_delivery_time_text::time;
      end if;
    exception when others then
      raise exception 'تاريخ أو وقت التسليم غير صالح';
    end;
  end if;$patch$);

  -- A retry must be compared with the original appointment before any clock
  -- cutoff is evaluated. NULL = NULL preserves retries of pre-scheduling orders.
  needle:=$n$v_existing.payment_method<>v_pay or v_existing.notes<>v_notes or v_existing.subtotal$n$;
  if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected create order retry comparison'; end if;
  src:=replace(src,needle,'v_existing.payment_method<>v_pay or v_existing.notes<>v_notes or v_existing.delivery_date is distinct from v_delivery_date or v_existing.delivery_time is distinct from v_delivery_time or v_existing.subtotal');

  needle:=$n$if v_way='توصيل' and not sweetstation.valid_delivery_address(v_address) then$n$;
  if position(needle in src)=0 then raise exception 'Unexpected create order address guard'; end if;
  src:=replace(src,needle,$patch$if v_delivery_date is null or v_delivery_time is null then raise exception 'اختر تاريخ وساعة التسليم.'; end if;
perform sweetstation.validate_order_schedule(v_delivery_date,v_delivery_time,pg_catalog.now());
$patch$||needle);

  needle:=$n$insert into sweetstation.orders(id,customer_name,phone,fulfillment,address,payment_method,notes,items,subtotal,delivery_fee,total,payment_status)$n$;
  if position(needle in src)=0 then raise exception 'Unexpected create order insert'; end if;
  src:=replace(src,needle,'insert into sweetstation.orders(id,customer_name,phone,fulfillment,address,payment_method,notes,items,subtotal,delivery_fee,total,payment_status,delivery_date,delivery_time)');
  needle:=$n$case when v_pay='كاش عند الاستلام' then 'غير مدفوع' else 'بانتظار المراجعة' end)$n$;
  if position(needle in src)=0 then raise exception 'Unexpected create order values'; end if;
  src:=replace(src,needle,'case when v_pay=''كاش عند الاستلام'' then ''غير مدفوع'' else ''بانتظار المراجعة'' end,v_delivery_date,v_delivery_time)');

  needle:=$n$v_existing.notes<>v_notes or v_existing.items<>v_items$n$;
  if position(needle in src)=0 then raise exception 'Unexpected create order conflict comparison'; end if;
  src:=replace(src,needle,'v_existing.notes<>v_notes or v_existing.delivery_date is distinct from v_delivery_date or v_existing.delivery_time is distinct from v_delivery_time or v_existing.items<>v_items');

  execute src;
end $migration$;

-- The public tracking capability exposes only the appointment in addition to
-- the existing status fields; it still exposes no customer or payment data.
create or replace function public.ss_track_order(p_id uuid) returns jsonb
language sql stable security definer set search_path TO '' as $$
  select pg_catalog.jsonb_build_object('status',o.order_status,'created_at',o.created_at,'order_number',o.order_number,
    'delivery_date',o.delivery_date,'delivery_time',o.delivery_time)
  from sweetstation.orders o where o.id=p_id;
$$;
revoke all on function public.ss_track_order(uuid) from public;
grant execute on function public.ss_track_order(uuid) to anon,authenticated;
