-- Expenses are explicitly dated entries; no automatic recurring charges or stock accounting.
create table sweetstation.expenses (
 id uuid primary key default gen_random_uuid(), expense_date date not null,
 kind text not null check(kind in ('fixed','variable')), category text not null,
 description text not null default '', amount numeric(12,2) not null check(amount > 0 and amount <= 10000000),
 revision integer not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index expenses_date_idx on sweetstation.expenses(expense_date desc,created_at desc);
alter table sweetstation.expenses enable row level security;
revoke all on sweetstation.expenses from public,anon,authenticated;
create table sweetstation.expense_audit (
 id bigint generated always as identity primary key, expense_id uuid not null, staff_id uuid not null,
 action text not null, before_value jsonb, after_value jsonb, changed_at timestamptz not null default now()
);
alter table sweetstation.expense_audit enable row level security;
revoke all on sweetstation.expense_audit from public,anon,authenticated;
create function public.ss_expense_report(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; sales numeric; fixed numeric; variable numeric; n bigint;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 then raise exception 'اختر فترة صحيحة لا تزيد على 366 يومًا'; end if;
 select coalesce(sum(subtotal),0) into sales from sweetstation.orders where order_status <> 'ملغي' and created_at >= (p_from::timestamp at time zone 'Africa/Cairo') and created_at < ((p_to+1)::timestamp at time zone 'Africa/Cairo');
 select coalesce(sum(amount) filter(where kind='fixed'),0),coalesce(sum(amount) filter(where kind='variable'),0),count(*) into fixed,variable,n from sweetstation.expenses where expense_date between p_from and p_to;
 select jsonb_build_object('basis','estimated_profit_v1','sales',sales,'fixed',fixed,'variable',variable,'expenses',fixed+variable,'profit',sales-fixed-variable,'expense_count',n,'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.expense_date desc,x.created_at desc,x.id) from (select * from sweetstation.expenses where expense_date between p_from and p_to order by expense_date desc,created_at desc,id limit 500) x),'[]'::jsonb)) into result;
 return result;
end $$;
revoke all on function public.ss_expense_report(date,date) from public,anon;
grant execute on function public.ss_expense_report(date,date) to authenticated;
create function public.ss_save_expense(p_id uuid,p_revision integer,p_date date,p_kind text,p_category text,p_description text,p_amount numeric) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old_row sweetstation.expenses%rowtype; new_row sweetstation.expenses%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_date is null or p_date < date '2000-01-01' or p_date > date '2100-12-31' or p_kind not in ('fixed','variable') or p_kind is null or length(btrim(coalesce(p_category,''))) not between 1 and 60 or length(coalesce(p_description,''))>300 or p_amount is null or p_amount <= 0 or p_amount>10000000 or p_amount<>round(p_amount,2) then raise exception 'راجع بيانات المصروف'; end if;
 if p_id is null then
  if p_revision is not null then raise exception 'إصدار غير صالح'; end if;
  insert into sweetstation.expenses(expense_date,kind,category,description,amount) values(p_date,p_kind,btrim(p_category),btrim(coalesce(p_description,'')),p_amount) returning * into new_row;
 else
  select * into old_row from sweetstation.expenses where id=p_id for update;
  if not found or old_row.revision is distinct from p_revision then raise exception 'المصروف اتغير أو اتحذف؛ حدّث التقرير'; end if;
  update sweetstation.expenses set expense_date=p_date,kind=p_kind,category=btrim(p_category),description=btrim(coalesce(p_description,'')),amount=p_amount,revision=revision+1,updated_at=now() where id=p_id returning * into new_row;
 end if;
 insert into sweetstation.expense_audit(expense_id,staff_id,action,before_value,after_value) values(new_row.id,auth.uid(),case when p_id is null then 'create' else 'update' end,case when p_id is null then null else to_jsonb(old_row) end,to_jsonb(new_row));
 return to_jsonb(new_row);
end $$;
revoke all on function public.ss_save_expense(uuid,integer,date,text,text,text,numeric) from public,anon;
grant execute on function public.ss_save_expense(uuid,integer,date,text,text,text,numeric) to authenticated;
create function public.ss_delete_expense(p_id uuid,p_revision integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare old_row sweetstation.expenses%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 select * into old_row from sweetstation.expenses where id=p_id for update;
 if not found or old_row.revision is distinct from p_revision then raise exception 'المصروف اتغير أو اتحذف؛ حدّث التقرير'; end if;
 insert into sweetstation.expense_audit(expense_id,staff_id,action,before_value) values(old_row.id,auth.uid(),'delete',to_jsonb(old_row));
 delete from sweetstation.expenses where id=p_id; return true;
end $$;
revoke all on function public.ss_delete_expense(uuid,integer) from public,anon;
grant execute on function public.ss_delete_expense(uuid,integer) to authenticated;
