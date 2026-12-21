-- Best-effort alert on a committed new order. Never block ordering when the
-- notification service is unavailable. The payload contains no order data.
create extension if not exists pg_net with schema extensions;
create or replace function sweetstation.notify_new_order() returns trigger
language plpgsql security definer set search_path = '' as $$
declare webhook_secret text;
begin
  select decrypted_secret into webhook_secret from vault.decrypted_secrets
  where name = 'order_alert_webhook_secret' limit 1;
  if webhook_secret is not null then
    perform net.http_post(
      url := 'https://zpdwiaukwigusvbxojfe.supabase.co/functions/v1/order-alert',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-order-alert-secret', webhook_secret),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  end if;
  return new;
exception when others then
  raise warning 'Order alert could not be queued';
  return new;
end $$;
revoke all on function sweetstation.notify_new_order() from public, anon, authenticated;
drop trigger if exists ss_notify_new_order on sweetstation.orders;
create trigger ss_notify_new_order after insert on sweetstation.orders
for each row execute function sweetstation.notify_new_order();
