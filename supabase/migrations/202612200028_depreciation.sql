-- Manual depreciation is stored in the existing expense ledger. The profit
-- report already deducts cost_class='other' once, so no second expense table or
-- second subtraction is needed.
create function public.ss_save_depreciation(p_date date,p_amount numeric,p_description text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_date is null or p_date<date '2000-01-01' or p_date>date '2100-12-31'
  or p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity')
  or p_amount<=0 or p_amount>10000000 or p_amount<>round(p_amount,2)
  or length(btrim(coalesce(p_description,'')))>300 then
  raise exception 'راجع بيانات الإهلاك';
 end if;
 return public.ss_save_expense_classified(null,null,p_date,'fixed','إهلاك',btrim(coalesce(p_description,'')),p_amount,'other');
end $$;
revoke all on function public.ss_save_depreciation(date,numeric,text) from public,anon;
grant execute on function public.ss_save_depreciation(date,numeric,text) to authenticated;

create function public.ss_depreciation_report(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare depreciation_total numeric; entry_count bigint; entry_rows jsonb; result jsonb;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 then raise exception 'اختار فترة صحيحة لا تزيد على ٣٦٦ يومًا'; end if;
 -- Keep the same category/classification as ss_save_depreciation. These rows
 -- are already included in ss_paid_net_profit_report.other_expenses.
 select coalesce(sum(amount),0),count(*) into depreciation_total,entry_count
 from sweetstation.expenses
 where expense_date between p_from and p_to and category='إهلاك' and cost_class='other';
 select coalesce(jsonb_agg(to_jsonb(x) order by x.expense_date desc,x.created_at desc,x.id),'[]'::jsonb)
 into entry_rows from (
  select id,expense_date,kind,category,description,amount,cost_class,revision,created_at
  from sweetstation.expenses
  where expense_date between p_from and p_to and category='إهلاك' and cost_class='other'
  order by expense_date desc,created_at desc,id limit 100
 ) x;
 select jsonb_build_object('basis','depreciation_report_v1','depreciation',depreciation_total,
  'expense_count',entry_count,'rows',entry_rows) into result;
 return result;
end $$;
revoke all on function public.ss_depreciation_report(date,date) from public,anon;
grant execute on function public.ss_depreciation_report(date,date) to authenticated;
