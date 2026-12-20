-- Cancellation is permanent at the owner's request. Only a non-personal UUID is
-- retained to prevent an old network retry recreating a deleted order.
create table if not exists sweetstation.cancelled_order_ids (id uuid primary key);
alter table sweetstation.cancelled_order_ids enable row level security;
revoke all on sweetstation.cancelled_order_ids from public, anon, authenticated;

create or replace function sweetstation.prevent_cancelled_retry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from sweetstation.cancelled_order_ids where id=new.id) then
    raise exception 'الطلب اتلغى واتمسح. ابدأ طلب جديد لو محتاج.';
  end if;
  return new;
end $$;
create or replace function sweetstation.remember_cancelled_id() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into sweetstation.cancelled_order_ids(id) values(old.id) on conflict do nothing;
  delete from sweetstation.order_edit_audit where order_id=old.id;
  return old;
end $$;
create or replace function sweetstation.remove_cancelled_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from sweetstation.orders where id=new.id and order_status='ملغي';
  return null;
end $$;
revoke all on function sweetstation.prevent_cancelled_retry() from public, anon, authenticated;
revoke all on function sweetstation.remember_cancelled_id() from public, anon, authenticated;
revoke all on function sweetstation.remove_cancelled_order() from public, anon, authenticated;
drop trigger if exists ss_cancelled_retry_guard on sweetstation.orders;
create trigger ss_cancelled_retry_guard before insert on sweetstation.orders for each row execute function sweetstation.prevent_cancelled_retry();
drop trigger if exists ss_remember_cancelled on sweetstation.orders;
create trigger ss_remember_cancelled before delete on sweetstation.orders for each row when (old.order_status='ملغي') execute function sweetstation.remember_cancelled_id();
drop trigger if exists ss_remove_cancelled on sweetstation.orders;
create trigger ss_remove_cancelled after insert or update of order_status on sweetstation.orders for each row when (new.order_status='ملغي') execute function sweetstation.remove_cancelled_order();
-- Apply the same permanent-deletion rule to orders already marked cancelled.
delete from sweetstation.orders where order_status='ملغي';
