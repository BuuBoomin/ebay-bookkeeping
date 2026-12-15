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

-- Postage labels from eBay fill in "Postage paid", split across an order's lines.
do $$
declare r record;
begin
  perform public.ebay_import_sales('[
    {"ebay_order_id":"P1","ebay_line_item_id":"PL1","sold_on":"2026-12-10","title":"Two things","sale_price":30,"shipping_charged":5,"fees":0,"refunded":0},
    {"ebay_order_id":"P1","ebay_line_item_id":"PL2","sold_on":"2026-12-10","title":"Two things","sale_price":15,"shipping_charged":0,"fees":0,"refunded":0},
    {"ebay_order_id":"P2","ebay_line_item_id":"PL3","sold_on":"2026-12-11","title":"Hand posted","sale_price":20,"shipping_charged":0,"fees":0,"refunded":0}
  ]'::jsonb);
  update public.sales set shipping_cost = 7.25 where ebay_line_item_id = 'PL3';

  select * into r from public.ebay_save_postage('[
    {"label_key":"T1:DEBIT:2026-12-11T01:00:00Z","transaction_id":"T1","ebay_order_id":"P1","amount":10.01,"transacted_at":"2026-12-11T01:00:00Z","memo":"Label"},
    {"label_key":"T1:DEBIT:2026-12-11T01:00:00Z","transaction_id":"T1","ebay_order_id":"P1","amount":10.01,"transacted_at":"2026-12-11T01:00:00Z","memo":"Label"},
    {"label_key":"T9:DEBIT:2026-12-11T02:00:00Z","transaction_id":"T9","ebay_order_id":"NOT-IMPORTED","amount":4,"transacted_at":"2026-12-11T02:00:00Z"},
    {"label_key":"T2:DEBIT:2026-12-12T01:00:00Z","transaction_id":"T2","ebay_order_id":"P2","amount":6,"transacted_at":"2026-12-12T01:00:00Z"},
    {"label_key":"T2:CREDIT:2026-12-12T03:00:00Z","transaction_id":"T2","ebay_order_id":"P2","amount":-6,"transacted_at":"2026-12-12T03:00:00Z"}
  ]'::jsonb);
  if r.saved <> 4 or r.updated <> 2 then raise exception 'first postage: % saved, % updated', r.saved, r.updated; end if;
  -- $10.01 split 35:15 → 7.00 and 3.00, the leftover cent on the first line.
  if (select shipping_cost from public.sales where ebay_line_item_id = 'PL1') <> 7.01
    or (select shipping_cost from public.sales where ebay_line_item_id = 'PL2') <> 3.00 then
    raise exception 'postage split wrong: %', (select json_agg(row(ebay_line_item_id, shipping_cost)) from public.sales where ebay_order_id = 'P1');
  end if;
  -- A label cancelled before it was used leaves the hand-entered figure.
  if (select shipping_cost from public.sales where ebay_line_item_id = 'PL3') <> 7.25 then
    raise exception 'cancelled label overwrote postage';
  end if;

  -- Your own change stays while eBay's figure is unchanged...
  update public.sales set shipping_cost = 12 where ebay_line_item_id = 'PL1';
  select * into r from public.ebay_save_postage('[{"label_key":"T1:DEBIT:2026-12-11T01:00:00Z","transaction_id":"T1","ebay_order_id":"P1","amount":10.01,"transacted_at":"2026-12-11T01:00:00Z","memo":"Label"}]'::jsonb);
  if r.saved <> 0 or r.updated <> 0 then raise exception 'unchanged postage: % saved, % updated', r.saved, r.updated; end if;
  if (select shipping_cost from public.sales where ebay_line_item_id = 'PL1') <> 12 then raise exception 'own postage edit lost'; end if;

  -- ...and eBay's figure wins again when it changes (a second label).
  select * into r from public.ebay_save_postage('[{"label_key":"T3:DEBIT:2026-12-13T01:00:00Z","transaction_id":"T3","ebay_order_id":"P1","amount":5,"transacted_at":"2026-12-13T01:00:00Z"}]'::jsonb);
  if r.saved <> 1 or r.updated <> 2 then raise exception 'second label: % saved, % updated', r.saved, r.updated; end if;
  if (select sum(shipping_cost) from public.sales where ebay_order_id = 'P1') <> 15.01 then raise exception 'second label total wrong'; end if;

  -- A sale imported after its label picks the label up.
  perform public.ebay_import_sales('[{"ebay_order_id":"NOT-IMPORTED","ebay_line_item_id":"PL9","sold_on":"2026-12-11","title":"Late","sale_price":9,"shipping_charged":0,"fees":0,"refunded":0}]'::jsonb);
  select * into r from public.ebay_save_postage();
  if r.updated <> 1 or (select shipping_cost from public.sales where ebay_line_item_id = 'PL9') <> 4 then
    raise exception 'late sale postage: % updated', r.updated;
  end if;
  raise notice 'OK: eBay postage labels fill in postage paid and keep your changes';
end $$;

-- B can't see A's labels or change A's sales with them.
select set_config('request.jwt.claims','{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
do $$
declare r record;
begin
  if (select count(*) from public.ebay_postage_labels) <> 0 then raise exception 'B sees A labels'; end if;
  select * into r from public.ebay_save_postage('[{"label_key":"X:DEBIT:2026-12-13T01:00:00Z","transaction_id":"X","ebay_order_id":"P1","amount":99,"transacted_at":"2026-12-13T01:00:00Z"}]'::jsonb);
  if r.updated <> 0 then raise exception 'B changed A sales'; end if;
  raise notice 'OK: eBay postage labels are kept apart per user';
end $$;


-- eBay listings: a copy is saved a page at a time; ended listings go once a copy finishes.
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
insert into public.ebay_connections (refresh_token) values ('test');
do $$
declare r record; c record;
begin
  select * into r from public.ebay_save_listings('[{"item_id":"L1","title":"Blue vase","price":20,"currency":"AUD","quantity_available":1,"watchers":2,"listing_type":"FixedPriceItem","started_at":"2026-12-01T00:00:00Z"},{"item_id":"L2","title":"Old lamp","price":35,"currency":"AUD","quantity_available":1}]'::jsonb,
    '2026-12-15T00:00:00Z', 2);
  if r.changed <> 2 or r.removed <> 0 then raise exception 'page 1: %', row_to_json(r); end if;
  select * into c from public.ebay_connections;
  if c.listings_next_page <> 2 or c.listings_synced_at is not null then raise exception 'copy not in progress: %', row_to_json(c); end if;
  select * into r from public.ebay_save_listings('[{"item_id":"L3","title":"Tea set","price":50,"currency":"AUD","quantity_available":3,"quantity_sold":1}]'::jsonb,
    '2026-12-15T00:00:00Z');
  if r.changed <> 1 or r.removed <> 0 or (select count(*) from public.ebay_listings) <> 3 then raise exception 'page 2: %', row_to_json(r); end if;
  select * into c from public.ebay_connections;
  if c.listings_next_page is not null or c.listings_synced_at is null then raise exception 'copy not finished: %', row_to_json(c); end if;

  -- The next copy: the vase's price changed, the lamp sold, the tea set is the
  -- same (a new end time on its own doesn't count as a change, but is saved).
  select * into r from public.ebay_save_listings('[{"item_id":"L1","title":"Blue vase","price":18,"currency":"AUD","quantity_available":1,"watchers":2,"listing_type":"FixedPriceItem","started_at":"2026-12-01T00:00:00Z"},{"item_id":"L3","title":"Tea set","price":50,"currency":"AUD","quantity_available":3,"quantity_sold":1,"ends_at":"2027-01-14T00:10:00Z"},{"item_id":"L3","title":"Tea set","price":50,"currency":"AUD","quantity_available":3,"quantity_sold":1,"ends_at":"2027-01-14T00:10:00Z"}]'::jsonb,
    '2026-12-15T00:10:00Z');
  if r.changed <> 1 or r.removed <> 1 then raise exception 'second copy: %', row_to_json(r); end if;
  if (select ends_at from public.ebay_listings where item_id = 'L3') <> '2027-01-14T00:10:00Z' then
    raise exception 'new end time not saved';
  end if;
  if (select string_agg(item_id || '=' || price, ',' order by item_id) from public.ebay_listings) <> 'L1=18.00,L3=50.00' then
    raise exception 'listings after second copy: %', (select string_agg(item_id || '=' || price, ',') from public.ebay_listings);
  end if;
  raise notice 'OK: eBay listings are copied a page at a time and ended ones removed';
end $$;

-- B can't see A's listings or remove them.
select set_config('request.jwt.claims','{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
do $$
declare r record;
begin
  if (select count(*) from public.ebay_listings) <> 0 then raise exception 'B sees A listings'; end if;
  -- Listings only exist for a connected eBay account.
  begin
    perform public.ebay_save_listings('[{"item_id":"N1","title":"No account"}]'::jsonb, now());
    raise exception 'should not get here';
  exception when foreign_key_violation then null;
  end;
  insert into public.ebay_connections (refresh_token) values ('test-b');
  select * into r from public.ebay_save_listings('[]'::jsonb, now());
  if r.removed <> 0 then raise exception 'B removed listings: %', row_to_json(r); end if;
  raise notice 'OK: eBay listings are kept apart per user';
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
do $$ begin
  if (select count(*) from public.ebay_listings) <> 2 then raise exception 'A lost listings'; end if;
end $$;

-- Background sync: only the site's secret key may act for a user.
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.ebay_import_sales('[{"ebay_order_id":"X1","ebay_line_item_id":"XL1","sold_on":"2026-12-10","title":"Sneaky","sale_price":1,"shipping_charged":0,"fees":0,"refunded":0}]'::jsonb,
      '22222222-2222-2222-2222-222222222222');
    raise exception 'should not get here';
  exception when others then
    if sqlerrm <> 'Not allowed' then raise; end if;
  end;
  begin
    perform public.ebay_save_postage('[]'::jsonb, '22222222-2222-2222-2222-222222222222');
    raise exception 'should not get here';
  exception when others then
    if sqlerrm <> 'Not allowed' then raise; end if;
  end;
  begin
    perform public.ebay_save_listings('[]'::jsonb, now(), null, '22222222-2222-2222-2222-222222222222');
    raise exception 'should not get here';
  exception when others then
    if sqlerrm <> 'Not allowed' then raise; end if;
  end;
  begin
    perform public.background_sync_register('https://evil.example');
    raise exception 'should not get here';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from private.background_sync;
    raise exception 'should not get here';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK: signed-in users cannot act for others or reach background sync settings';
end $$;

reset role;
set local role service_role;
select set_config('request.jwt.claims','{"role":"service_role"}', true);
do $$
declare r record;
begin
  select * into r from public.ebay_import_sales('[{"ebay_order_id":"BG1","ebay_line_item_id":"BGL1","sold_on":"2026-12-14","title":"Sold overnight","sale_price":25,"shipping_charged":0,"fees":2,"refunded":0}]'::jsonb,
    '22222222-2222-2222-2222-222222222222');
  if r.added <> 1 then raise exception 'background import added %', r.added; end if;
  if (select user_id from public.sales where ebay_line_item_id = 'BGL1') <> '22222222-2222-2222-2222-222222222222' then
    raise exception 'background sale saved for the wrong user';
  end if;
  select * into r from public.ebay_save_postage('[{"label_key":"BGT:DEBIT:2026-12-14T01:00:00Z","transaction_id":"BGT","ebay_order_id":"BG1","amount":8.8,"transacted_at":"2026-12-14T01:00:00Z"}]'::jsonb,
    '22222222-2222-2222-2222-222222222222');
  if r.updated <> 1 or (select shipping_cost from public.sales where ebay_line_item_id = 'BGL1') <> 8.80 then
    raise exception 'background postage: % updated', r.updated;
  end if;
  select * into r from public.ebay_save_listings('[{"item_id":"BGI","title":"Listed overnight","price":12}]'::jsonb, now(), null,
    '22222222-2222-2222-2222-222222222222');
  if r.changed <> 1 or (select user_id from public.ebay_listings where item_id = 'BGI') <> '22222222-2222-2222-2222-222222222222' then
    raise exception 'background listings: %', row_to_json(r);
  end if;
  delete from public.ebay_connections where user_id = '22222222-2222-2222-2222-222222222222';
  if exists (select 1 from public.ebay_listings where item_id = 'BGI') then
    raise exception 'listings stayed after disconnecting';
  end if;
  begin
    perform public.ebay_import_sales('[]'::jsonb);
    raise exception 'should not get here';
  exception when others then
    if sqlerrm <> 'Not signed in' then raise; end if;
  end;

  select * into r from public.background_sync_register('https://example.test/api/background/ebay-sync');
  if r.site_url <> 'https://example.test/api/background/ebay-sync' or not r.cron_available or not r.scheduled then
    raise exception 'register: %', row_to_json(r);
  end if;
  if public.background_sync_check('wrong') or public.background_sync_check(null) then
    raise exception 'a wrong password was accepted';
  end if;
  reset role;
  if not public.background_sync_check((select token from private.background_sync)) then
    raise exception 'the right password was refused';
  end if;
  if (select last_run_at from private.background_sync) is null then raise exception 'run not recorded'; end if;
  raise notice 'OK: the background sync acts for a user only with the secret key, and checks its password';
end $$;
rollback;
