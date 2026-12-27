-- Send the committed order to the authenticated Edge Function for a Telegram
-- notification and its server-generated PDF invoice. This is best effort: a
-- Telegram or network failure must never roll back the customer's order.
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
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-order-alert-secret', webhook_secret
      ),
      body := jsonb_build_object('order', jsonb_build_object(
        'id', new.id,
        'order_number', new.order_number,
        'created_at', new.created_at,
        'customer_name', new.customer_name,
        'phone', new.phone,
        'fulfillment', new.fulfillment,
        'address', new.address,
        'payment_method', new.payment_method,
        'notes', new.notes,
        'items', new.items,
        'subtotal', new.subtotal,
        'delivery_fee', new.delivery_fee,
        'total', new.total,
        'order_status', new.order_status,
        'payment_status', new.payment_status,
        'delivery_date', new.delivery_date,
        'delivery_time', new.delivery_time
      )),
      timeout_milliseconds := 15000
    );
  end if;
  return new;
exception when others then
  raise warning 'Order alert could not be queued';
  return new;
end $$;

revoke all on function sweetstation.notify_new_order() from public, anon, authenticated;

-- Only a real insert emits an alert. Identical RPC retries return the existing
-- row without another insert, and status/payment updates do not emit alerts.
drop trigger if exists ss_notify_new_order on sweetstation.orders;
create trigger ss_notify_new_order after insert on sweetstation.orders
for each row execute function sweetstation.notify_new_order();
