-- Unclassified historical entries remain unknown until a staff member reviews them.
alter table sweetstation.expenses add column cost_class text check(cost_class in ('ingredients','other'));
create function public.ss_save_expense_classified(p_id uuid,p_revision integer,p_date date,p_kind text,p_category text,p_description text,p_amount numeric,p_cost_class text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare saved jsonb; updated sweetstation.expenses%rowtype;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 if p_cost_class is null or p_cost_class not in ('ingredients','other') then raise exception 'حدد هل المصروف مشتريات خامات أم مصروف آخر'; end if;
 saved:=public.ss_save_expense(p_id,p_revision,p_date,p_kind,p_category,p_description,p_amount);
 update sweetstation.expenses set cost_class=p_cost_class where id=(saved->>'id')::uuid returning * into updated;
 insert into sweetstation.expense_audit(expense_id,staff_id,action,before_value,after_value) values(updated.id,auth.uid(),'classify',saved,to_jsonb(updated));
 return to_jsonb(updated);
end $$;
revoke all on function public.ss_save_expense_classified(uuid,integer,date,text,text,text,numeric,text) from public,anon;
grant execute on function public.ss_save_expense_classified(uuid,integer,date,text,text,text,numeric,text) to authenticated;
create function public.ss_net_profit_report(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare costs jsonb; other_expenses numeric; ingredients_purchases numeric; unclassified bigint; net numeric;
begin
 if not public.ss_is_staff() then raise exception 'غير مصرح'; end if;
 costs:=public.ss_cost_report(p_from,p_to);
 select coalesce(sum(amount) filter(where cost_class='other'),0),coalesce(sum(amount) filter(where cost_class='ingredients'),0),count(*) filter(where cost_class is null) into other_expenses,ingredients_purchases,unclassified from sweetstation.expenses where expense_date between p_from and p_to;
 if (costs->>'incomplete_count')::bigint=0 and unclassified=0 then net:=(costs->>'eligible_contribution')::numeric-other_expenses; end if;
 return jsonb_build_object('basis','estimated_net_profit_v1','orders',costs->'order_count','incomplete_orders',costs->'incomplete_count','revenue',costs->'eligible_revenue','ingredient_cost',costs->'eligible_cost','other_expenses',other_expenses,'ingredient_purchases_excluded',ingredients_purchases,'unclassified_expenses',unclassified,'net_profit',net);
end $$;
revoke all on function public.ss_net_profit_report(date,date) from public,anon;
grant execute on function public.ss_net_profit_report(date,date) to authenticated;
