-- Bookkeeping core: settings, purchases, stock items, sales, expenses.
-- Every table belongs to one user, and row level security means each user
-- can only ever see or change their own rows.
--
-- Safe to run more than once: it creates whatever is missing and leaves
-- your data alone.

-- ---------------------------------------------------------------------------
-- Settings (one row per user)
-- ---------------------------------------------------------------------------
create table if not exists public.settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  tax_year_start_month smallint not null default 1 check (tax_year_start_month between 1 and 12),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Purchases: stock you bought (a single thing or a whole lot)
-- ---------------------------------------------------------------------------
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purchased_on date not null default current_date,
  source text not null default '',
  description text not null default '',
  total_cost numeric(12, 2) not null default 0 check (total_cost >= 0),
  notes text not null default '',
  receipt_path text,
  created_at timestamptz not null default now()
);
create index if not exists purchases_user_date on public.purchases (user_id, purchased_on desc);

-- ---------------------------------------------------------------------------
-- Items: individual things you have to sell
-- ---------------------------------------------------------------------------
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purchase_id uuid references public.purchases (id) on delete set null,
  name text not null check (char_length(name) > 0),
  cost numeric(12, 2) not null default 0 check (cost >= 0),
  status text not null default 'in_stock'
    check (status in ('in_stock', 'listed', 'sold', 'written_off')),
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists items_user_status on public.items (user_id, status);
create index if not exists items_purchase on public.items (purchase_id);

-- ---------------------------------------------------------------------------
-- Sales: eBay orders and anything sold in person
-- ---------------------------------------------------------------------------
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sold_on date not null default current_date,
  channel text not null default 'ebay' check (channel in ('ebay', 'in_person', 'other')),
  title text not null check (char_length(title) > 0),
  item_id uuid references public.items (id) on delete set null,
  sale_price numeric(12, 2) not null default 0 check (sale_price >= 0),
  shipping_charged numeric(12, 2) not null default 0 check (shipping_charged >= 0),
  fees numeric(12, 2) not null default 0 check (fees >= 0),
  shipping_cost numeric(12, 2) not null default 0 check (shipping_cost >= 0),
  refunded numeric(12, 2) not null default 0 check (refunded >= 0),
  -- What the thing cost you. Copied from the stock item when one is linked.
  cost_of_goods numeric(12, 2) not null default 0 check (cost_of_goods >= 0),
  notes text not null default '',
  ebay_order_id text,
  ebay_line_item_id text,
  created_at timestamptz not null default now()
);
create index if not exists sales_user_date on public.sales (user_id, sold_on desc);
-- An item can only be sold once.
create unique index if not exists sales_item_once on public.sales (item_id) where item_id is not null;
-- Imported eBay order lines are never duplicated.
create unique index if not exists sales_ebay_line on public.sales (user_id, ebay_line_item_id)
  where ebay_line_item_id is not null;

-- ---------------------------------------------------------------------------
-- Expenses: supplies, postage, fuel, subscriptions...
-- ---------------------------------------------------------------------------
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  spent_on date not null default current_date,
  category text not null default 'Other',
  description text not null default '',
  amount numeric(12, 2) not null check (amount >= 0),
  notes text not null default '',
  receipt_path text,
  created_at timestamptz not null default now()
);
create index if not exists expenses_user_date on public.expenses (user_id, spent_on desc);

-- ---------------------------------------------------------------------------
-- Row level security: you only see your own rows
-- ---------------------------------------------------------------------------
alter table public.settings enable row level security;
alter table public.purchases enable row level security;
alter table public.items enable row level security;
alter table public.sales enable row level security;
alter table public.expenses enable row level security;

-- Signed-in users may use the tables; the policies below limit them to
-- their own rows. (Most projects grant this by default; this makes sure.)
grant select, insert, update, delete
  on public.settings, public.purchases, public.items, public.sales, public.expenses
  to authenticated;

drop policy if exists "Own settings" on public.settings;
create policy "Own settings" on public.settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Own purchases" on public.purchases;
create policy "Own purchases" on public.purchases for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Own items" on public.items;
create policy "Own items" on public.items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Own sales" on public.sales;
create policy "Own sales" on public.sales for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Own expenses" on public.expenses;
create policy "Own expenses" on public.expenses for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Keep stock and sales in step
-- ---------------------------------------------------------------------------

-- A stock item can only point at one of your own purchases.
create or replace function public.items_check_purchase() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.purchase_id is not null and not exists (
    select 1 from public.purchases where id = new.purchase_id and user_id = new.user_id
  ) then
    raise exception 'Purchase not found';
  end if;
  return new;
end $$;

create or replace trigger items_check_purchase
  before insert or update of purchase_id on public.items
  for each row execute function public.items_check_purchase();

-- A sale linked to a stock item takes its cost from that item.
create or replace function public.sales_link_item() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  v_cost numeric(12, 2);
begin
  if new.item_id is not null then
    select cost into v_cost from public.items where id = new.item_id and user_id = new.user_id;
    if not found then
      raise exception 'Stock item not found';
    end if;
    new.cost_of_goods := v_cost;
  end if;
  return new;
end $$;

create or replace trigger sales_link_item
  before insert or update on public.sales
  for each row execute function public.sales_link_item();

-- Selling an item marks it sold; deleting or unlinking the sale puts it back in stock.
create or replace function public.sales_item_status() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.item_id is not null
     and (tg_op = 'DELETE' or old.item_id is distinct from new.item_id) then
    update public.items set status = 'in_stock' where id = old.item_id and status = 'sold';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.item_id is not null then
    update public.items set status = 'sold' where id = new.item_id and status <> 'sold';
  end if;
  return null;
end $$;

create or replace trigger sales_item_status
  after insert or update of item_id or delete on public.sales
  for each row execute function public.sales_item_status();

-- Changing what an item cost updates the sale it belongs to.
create or replace function public.items_cost_to_sales() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.sales set cost_of_goods = new.cost where item_id = new.id;
  return null;
end $$;

create or replace trigger items_cost_to_sales
  after update of cost on public.items
  for each row when (old.cost is distinct from new.cost)
  execute function public.items_cost_to_sales();

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------

-- Totals for a date range (null start/end = no limit).
create or replace function public.period_summary(p_start date default null, p_end date default null)
returns table (
  sales_count bigint,
  income numeric,
  fees numeric,
  shipping_cost numeric,
  cost_of_goods numeric,
  purchases_total numeric,
  expenses_total numeric,
  stock_count bigint,
  stock_cost numeric
)
language sql stable security invoker set search_path = '' as $$
  select
    count(*),
    coalesce(sum(s.sale_price + s.shipping_charged - s.refunded), 0),
    coalesce(sum(s.fees), 0),
    coalesce(sum(s.shipping_cost), 0),
    coalesce(sum(s.cost_of_goods), 0),
    (select coalesce(sum(p.total_cost), 0) from public.purchases p
      where (p_start is null or p.purchased_on >= p_start)
        and (p_end is null or p.purchased_on <= p_end)),
    (select coalesce(sum(e.amount), 0) from public.expenses e
      where (p_start is null or e.spent_on >= p_start)
        and (p_end is null or e.spent_on <= p_end)),
    (select count(*) from public.items i where i.status in ('in_stock', 'listed')),
    (select coalesce(sum(i.cost), 0) from public.items i where i.status in ('in_stock', 'listed'))
  from public.sales s
  where (p_start is null or s.sold_on >= p_start)
    and (p_end is null or s.sold_on <= p_end);
$$;

-- The same totals broken down by month (only months with activity).
create or replace function public.monthly_summary(p_start date default null, p_end date default null)
returns table (
  month date,
  sales_count bigint,
  income numeric,
  selling_costs numeric,
  cost_of_goods numeric,
  purchases_total numeric,
  expenses_total numeric
)
language sql stable security invoker set search_path = '' as $$
  with s as (
    select date_trunc('month', sold_on)::date as month,
      count(*) as sales_count,
      sum(sale_price + shipping_charged - refunded) as income,
      sum(fees + shipping_cost) as selling_costs,
      sum(cost_of_goods) as cost_of_goods
    from public.sales
    where (p_start is null or sold_on >= p_start) and (p_end is null or sold_on <= p_end)
    group by 1
  ),
  p as (
    select date_trunc('month', purchased_on)::date as month, sum(total_cost) as purchases_total
    from public.purchases
    where (p_start is null or purchased_on >= p_start) and (p_end is null or purchased_on <= p_end)
    group by 1
  ),
  e as (
    select date_trunc('month', spent_on)::date as month, sum(amount) as expenses_total
    from public.expenses
    where (p_start is null or spent_on >= p_start) and (p_end is null or spent_on <= p_end)
    group by 1
  ),
  months as (
    select month from s union select month from p union select month from e
  )
  select m.month,
    coalesce(s.sales_count, 0),
    coalesce(s.income, 0),
    coalesce(s.selling_costs, 0),
    coalesce(s.cost_of_goods, 0),
    coalesce(p.purchases_total, 0),
    coalesce(e.expenses_total, 0)
  from months m
  left join s on s.month = m.month
  left join p on p.month = m.month
  left join e on e.month = m.month
  order by m.month desc;
$$;

revoke execute on function public.period_summary(date, date) from public, anon;
revoke execute on function public.monthly_summary(date, date) from public, anon;
grant execute on function public.period_summary(date, date) to authenticated;
grant execute on function public.monthly_summary(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Receipt photos: a private storage bucket, one folder per user
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts', 'receipts', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Receipts: read own" on storage.objects;
create policy "Receipts: read own" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Receipts: upload own" on storage.objects;
create policy "Receipts: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Receipts: update own" on storage.objects;
create policy "Receipts: update own" on storage.objects for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Receipts: delete own" on storage.objects;
create policy "Receipts: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
