\set ON_ERROR_STOP 1
begin;
insert into auth.users (id, email, aud, role) values
 ('11111111-1111-1111-1111-111111111111','a@test.local','authenticated','authenticated'),
 ('22222222-2222-2222-2222-222222222222','b@test.local','authenticated','authenticated');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

insert into public.purchases (id, purchased_on, source, total_cost) values ('aaaaaaaa-0000-0000-0000-000000000001','2026-12-01','Garage sale', 20);
insert into public.items (id, purchase_id, name, cost) values
 ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','Lamp',12.5),
 ('bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','Vase',7.5);
insert into public.sales (id, sold_on, title, item_id, sale_price, shipping_charged, fees, shipping_cost)
 values ('cccccccc-0000-0000-0000-000000000001','2026-12-05','Lamp','bbbbbbbb-0000-0000-0000-000000000001', 45, 10, 6.6, 9.2);
insert into public.expenses (spent_on, category, amount) values ('2026-12-03','Supplies', 4.99);

select 'item status after sale' t, name, status from public.items order by name;
select 'sale cogs' t, cost_of_goods from public.sales;
update public.items set cost = 15 where name = 'Lamp';
select 'cogs after item cost change' t, cost_of_goods from public.sales;
select 'summary dec' t, * from public.period_summary('2026-12-01','2026-12-31');
select 'monthly' t, * from public.monthly_summary(null, null);

-- selling the same item twice should fail
savepoint s1;
do $$ begin
  insert into public.sales (title, item_id) values ('Lamp again','bbbbbbbb-0000-0000-0000-000000000001');
  raise exception 'should not get here';
exception when unique_violation then raise notice 'OK: item cannot be sold twice';
end $$;

delete from public.sales where id = 'cccccccc-0000-0000-0000-000000000001';
select 'status after sale deleted' t, name, status from public.items where name='Lamp';

-- user B sees nothing and can't link to A's item
select set_config('request.jwt.claims','{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
select 'B sees purchases' t, count(*) from public.purchases;
select 'B summary' t, * from public.period_summary();
do $$ begin
  insert into public.sales (title, item_id) values ('steal','bbbbbbbb-0000-0000-0000-000000000002');
  raise exception 'should not get here';
exception when others then raise notice 'OK: B blocked from A item: %', sqlerrm;
end $$;
do $$ begin
  insert into public.purchases (user_id, total_cost) values ('11111111-1111-1111-1111-111111111111', 1);
  raise exception 'should not get here';
exception when insufficient_privilege then raise notice 'OK: B cannot write rows as A';
end $$;
-- eBay import (as user B): adds new lines, updates eBay's figures only,
-- keeps what you changed, and never adds a cancelled order it hadn't seen.
do $$
declare r record;
begin
  select * into r from public.ebay_import_sales('[
    {"ebay_order_id":"O1","ebay_line_item_id":"L1","ebay_item_id":"I1","sold_on":"2026-12-10","title":"Camera","sale_price":100,"shipping_charged":12,"fees":13.5,"refunded":0,"skip_if_new":false},
    {"ebay_order_id":"O2","ebay_line_item_id":"L2","ebay_item_id":"I2","sold_on":"2026-12-11","title":"Lens","sale_price":50,"shipping_charged":0,"fees":null,"refunded":0,"skip_if_new":false},
    {"ebay_order_id":"O3","ebay_line_item_id":"L3","ebay_item_id":"I3","sold_on":"2026-12-12","title":"Cancelled","sale_price":20,"shipping_charged":0,"fees":0,"refunded":20,"skip_if_new":true}
  ]'::jsonb);
  if r.added <> 2 or r.updated <> 0 then raise exception 'first import: % added, % updated', r.added, r.updated; end if;

  update public.sales set title = 'My camera', shipping_cost = 9.5, notes = 'mine' where ebay_line_item_id = 'L1';

  select * into r from public.ebay_import_sales('[
    {"ebay_order_id":"O1","ebay_line_item_id":"L1","ebay_item_id":"I1","sold_on":"2026-12-10","title":"Camera","sale_price":100,"shipping_charged":12,"fees":13.5,"refunded":30,"skip_if_new":false},
    {"ebay_order_id":"O2","ebay_line_item_id":"L2","ebay_item_id":"I2","sold_on":"2026-12-11","title":"Lens","sale_price":50,"shipping_charged":0,"fees":null,"refunded":0,"skip_if_new":false}
  ]'::jsonb);
  if r.added <> 0 or r.updated <> 1 then raise exception 'second import: % added, % updated', r.added, r.updated; end if;

  select * into r from public.sales where ebay_line_item_id = 'L1';
  if r.title <> 'My camera' or r.shipping_cost <> 9.5 or r.notes <> 'mine' or r.refunded <> 30 or r.fees <> 13.5 then
    raise exception 'L1 after update: %', row_to_json(r);
  end if;
  if (select count(*) from public.sales where ebay_line_item_id = 'L3') <> 0 then
    raise exception 'cancelled order was added';
  end if;
  raise notice 'OK: eBay import adds, updates and keeps your changes';
end $$;

-- A's eBay lines are invisible to B and can't be overwritten by B.
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
do $$
declare r record;
begin
  select * into r from public.ebay_import_sales('[{"ebay_order_id":"O1","ebay_line_item_id":"L1","sold_on":"2026-12-10","title":"A camera","sale_price":1,"shipping_charged":0,"fees":0,"refunded":0}]'::jsonb);
  if r.added <> 1 or r.updated <> 0 then raise exception 'A import: % added, % updated', r.added, r.updated; end if;
  if (select count(*) from public.sales where ebay_line_item_id = 'L1') <> 1 then raise exception 'A sees B lines'; end if;
  raise notice 'OK: eBay imports are kept apart per user';
end $$;
rollback;
