const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('menu inserts stay staff-only and expose the category to both reads',()=>{
  const s=fs.readFileSync('supabase/migrations/202612200025_add_menu_products.sql','utf8');
  assert.match(s,/if not public\.ss_is_staff\(\) then raise exception/);
  assert.match(s,/revoke all on function public\.ss_insert_menu\(text,text,integer,text,text,text,text,boolean\) from public,anon/);
  assert.match(s,/grant execute on function public\.ss_insert_menu\(text,text,integer,text,text,text,text,boolean\) to authenticated/);
  assert.match(s,/alter table sweetstation\.menu alter column category set not null/);
  assert.match(s,/check \(item_index >= 0\)/);
  assert.match(s,/insert into sweetstation\.menu_edit_audit/);
  assert.match(s,/'price_confirmed',price_confirmed,'category',category/);
  assert.match(s,/'revision',revision,'price_confirmed',price_confirmed,'category',category/);
  assert.match(s,/length\(btrim\(coalesce\(p_category,''\)\)\) not between 1 and 40/);
});
test('order guards follow the live catalogue length instead of eleven items',()=>{
  const s=fs.readFileSync('supabase/migrations/202612200025_add_menu_products.sql','utf8');
  assert.match(s,/jsonb_array_length\(v_q\) > \(select count\(\*\) from sweetstation\.menu\)/);
  assert.match(s,/while jsonb_array_length\(v_q\) < \(select count\(\*\) from sweetstation\.menu\) loop/);
  assert.match(s,/for i in 0\.\.jsonb_array_length\(v_q\)-1 loop/);
  assert.match(s,/expectedNames''\) <> \(select count\(\*\) from sweetstation\.menu\)/);
  assert.match(s,/expectedPrices''\) <> \(select count\(\*\) from sweetstation\.menu\)/);
  assert.match(s,/jsonb_array_length\(p_items\) > \(select count\(\*\) from sweetstation\.menu\)/);
  assert.match(s,/then \(item->>''index''\)::integer < \(select count\(\*\) from sweetstation\.menu\) else false end\)/);
  assert.match(s,/Unexpected cart length check/);
  assert.match(s,/Unexpected catalogue loop/);
});
