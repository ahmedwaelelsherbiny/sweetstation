-- Basic volume guard only. This does not verify customers or stop targeted spam.
create index if not exists sweetstation_orders_created_idx on sweetstation.orders(created_at desc);
create or replace function sweetstation.limit_order_volume()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_phone text;
begin
  -- Serialize volume checks so simultaneous submissions cannot pass the cap together.
  perform pg_catalog.pg_advisory_xact_lock(720253, 1);
  -- An idempotent replay is not a new order, and must remain possible when limits are hit.
  if exists(select 1 from sweetstation.orders where id = new.id) then return new; end if;
  v_phone := pg_catalog.regexp_replace(new.phone, '^(\+?20)', '0');
  if (select count(*) from sweetstation.orders where created_at >= pg_catalog.now() - interval '10 minutes') >= 30 then
    raise exception 'الطلبات كتيرة دلوقتي، حاول بعد شوية';
  end if;
  if (select count(*) from sweetstation.orders where created_at >= pg_catalog.now() - interval '10 minutes'
      and pg_catalog.regexp_replace(phone, '^(\+?20)', '0') = v_phone) >= 3 then
    raise exception 'وصلت للحد المؤقت من الطلبات، حاول بعد شوية';
  end if;
  return new;
end $$;
revoke all on function sweetstation.limit_order_volume() from public, anon, authenticated;
drop trigger if exists limit_order_volume on sweetstation.orders;
create trigger limit_order_volume before insert on sweetstation.orders for each row execute function sweetstation.limit_order_volume();
-- This particular option is hidden in the storefront pending a matching photo and confirmation.
update sweetstation.menu set available = false where item_index = 5;
