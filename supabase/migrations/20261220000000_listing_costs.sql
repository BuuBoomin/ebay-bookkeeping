-- ---------------------------------------------------------------------------
-- What you paid for what you list on eBay
-- ---------------------------------------------------------------------------
-- You enter what you paid from the Listings tab. That creates (or uses) a
-- purchase and links it to the eBay item number. When the item sells, the
-- cost follows it into the sale. The link is kept by item number alone, so
-- it survives the listing ending, its title or price changing, and old
-- listings being cleared out of the Listings tab.
--
-- Safe to run more than once: it adds whatever is missing and keeps your data.

-- Sales: how many units an eBay order line was for, and where its cost came
-- from: 'listing' (filled in from the listing's purchase), 'manual' (you
-- typed it), 'item' (an old stock item). Null means no cost yet.
alter table public.sales add column if not exists quantity integer;
alter table public.sales add column if not exists cost_source text;
alter table public.sales add column if not exists listing_cost_id uuid;
do $$ begin
  alter table public.sales add constraint sales_quantity_check check (quantity is null or quantity > 0);
exception when duplicate_object then null;
end $$;
do $$ begin
  alter table public.sales add constraint sales_cost_source_check
    check (cost_source is null or cost_source in ('listing', 'manual', 'item'));
exception when duplicate_object then null;
end $$;

-- Costs already in your books stay exactly as they are and are never replaced.
update public.sales set cost_source = 'item' where item_id is not null and cost_source is null;
update public.sales set cost_source = 'manual'
  where item_id is null and cost_of_goods > 0 and cost_source is null;

-- Purchases made from a listing remember it, and a repeated tap can't add one twice.
alter table public.purchases add column if not exists ebay_item_id text;
alter table public.purchases add column if not exists client_request_id uuid;
create unique index if not exists purchases_request_once
  on public.purchases (user_id, client_request_id) where client_request_id is not null;

create table if not exists public.ebay_listing_costs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Which eBay account and environment the item number belongs to.
  environment text not null default 'production' check (environment in ('production', 'sandbox')),
  ebay_user_id text,
  ebay_item_id text not null check (ebay_item_id ~ '^[0-9]{1,20}$'),
  -- Reserved for listings with variations; '' is the whole listing.
  variation_key text not null default '',
  -- Deleting a purchase that's linked to a listing is refused, so costs never vanish.
  purchase_id uuid not null references public.purchases (id) on delete restrict,
  item_id uuid references public.items (id) on delete set null,
  -- How many units this cost covers, and what they cost in all.
  quantity integer not null default 1 check (quantity between 1 and 100000),
  cost numeric(12, 2) not null check (cost >= 0),
  title text not null default '',
  -- When the item was first listed (kept when it's relisted).
  listed_at timestamptz,
  -- Your own figures for the listing's profit estimate. Null = use the usual estimate.
  est_fees numeric(12, 2) check (est_fees >= 0),
  est_postage numeric(12, 2) check (est_postage >= 0),
  est_buyer_postage numeric(12, 2) check (est_buyer_postage >= 0),
  est_packaging numeric(12, 2) check (est_packaging >= 0),
  est_ads numeric(12, 2) check (est_ads >= 0),
  request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, ebay_item_id, variation_key)
);
create index if not exists ebay_listing_costs_purchase on public.ebay_listing_costs (purchase_id);
create unique index if not exists ebay_listing_costs_request
  on public.ebay_listing_costs (user_id, request_id) where request_id is not null;

alter table public.ebay_listing_costs enable row level security;
grant select, insert, update, delete on public.ebay_listing_costs to authenticated;
drop policy if exists "Own listing costs" on public.ebay_listing_costs;
create policy "Own listing costs" on public.ebay_listing_costs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

do $$ begin
  alter table public.sales add constraint sales_listing_cost_id_fkey
    foreign key (listing_cost_id) references public.ebay_listing_costs (id) on delete set null;
exception when duplicate_object then null;
end $$;
create index if not exists sales_user_ebay_item on public.sales (user_id, ebay_item_id)
  where ebay_item_id is not null;

-- What units p_from up to (not including) p_to of a cost cost, in cents. The
-- total is split into whole cents, with any spare cents on the first units,
-- so every unit's share adds back up to exactly the total.
create or replace function public.listing_units_cost(p_cents bigint, p_quantity integer, p_from integer, p_to integer)
returns bigint
language sql immutable set search_path = '' as $$
  select case
    when p_quantity is null or p_quantity < 1 or p_to <= p_from then 0::bigint
    else (least(p_to, p_quantity) - greatest(p_from, 0))::bigint * (p_cents / p_quantity)
      + greatest(0, least(least(p_to, p_quantity)::bigint, p_cents % p_quantity) - greatest(p_from, 0))
  end
$$;
grant execute on function public.listing_units_cost(bigint, integer, integer, integer)
  to authenticated, service_role;

-- A sale that was fully refunded (or cancelled) gives the item back, so it
-- doesn't use up a unit.
create or replace function public.sale_units(p_quantity integer, p_price numeric, p_postage numeric, p_refunded numeric)
returns integer
language sql immutable set search_path = '' as $$
  select case when p_refunded > 0 and p_refunded >= p_price + p_postage then 0 else coalesce(p_quantity, 1) end
$$;
grant execute on function public.sale_units(integer, numeric, numeric, numeric) to authenticated, service_role;

-- Never assign more of a purchase than it cost.
create or replace function public.ebay_listing_costs_check() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  v_total numeric;
  v_used numeric;
begin
  select total_cost into v_total from public.purchases
    where id = new.purchase_id and user_id = new.user_id for update;
  if not found then
    raise exception 'Purchase not found';
  end if;
  select coalesce(sum(cost), 0) into v_used from public.ebay_listing_costs
    where purchase_id = new.purchase_id and id <> new.id;
  v_used := v_used + coalesce((select sum(cost) from public.items where purchase_id = new.purchase_id), 0);
  if v_used + new.cost > v_total then
    raise exception 'Only % of that purchase is left to assign', greatest(v_total - v_used, 0)
      using errcode = 'P0001', hint = 'over_allocated';
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace trigger ebay_listing_costs_check
  before insert or update on public.ebay_listing_costs
  for each row execute function public.ebay_listing_costs_check();

-- A purchase's total can't drop below what's been assigned to listings.
create or replace function public.purchases_check_assigned() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  v_listings numeric;
begin
  select coalesce(sum(cost), 0) into v_listings from public.ebay_listing_costs where purchase_id = new.id;
  if v_listings > 0 and new.total_cost < v_listings
      + coalesce((select sum(cost) from public.items where purchase_id = new.id), 0) then
    raise exception 'That total is less than what''s assigned to listings'
      using errcode = 'P0001', hint = 'below_assigned';
  end if;
  return new;
end $$;

create or replace trigger purchases_check_assigned
  before update of total_cost on public.purchases
  for each row execute function public.purchases_check_assigned();

-- Gives eBay sales of items with a recorded cost their share of it: the first
-- units sold take the first units' cost. Sales you've given a cost by hand,
-- and sales of old stock items, are left alone (but still use up units).
-- p_user is for the site's background sync, as with ebay_import_sales.
create or replace function public.ebay_apply_listing_costs(p_item_ids text[] default null, p_user uuid default null)
returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := coalesce(p_user, auth.uid());
  v_changed integer := 0;
  v_cleared integer := 0;
begin
  if v_user is null then
    raise exception 'Not signed in';
  end if;
  if v_user is distinct from auth.uid() and current_user <> 'service_role' then
    raise exception 'Not allowed';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('listing-costs:' || v_user::text, 0));

  with alloc as (
    select c.id, c.ebay_item_id, c.quantity, round(c.cost * 100)::bigint as cents
    from public.ebay_listing_costs c
    where c.user_id = v_user and (p_item_ids is null or c.ebay_item_id = any (p_item_ids))
  ),
  sold as (
    select s.id as sale_id, a.id as alloc_id, a.quantity, a.cents, s.cost_source, s.sold_on, s.created_at,
      public.sale_units(s.quantity, s.sale_price, s.shipping_charged, s.refunded) as units
    from public.sales s
    join alloc a on a.ebay_item_id = s.ebay_item_id
    where s.user_id = v_user and s.item_id is null
  ),
  placed as (
    select *, coalesce(sum(units) over (
      partition by alloc_id order by sold_on, created_at, sale_id
      rows between unbounded preceding and 1 preceding), 0)::integer as before
    from sold
  ),
  costed as (
    select sale_id, alloc_id,
      public.listing_units_cost(cents, quantity, least(before, quantity), least(before + units, quantity)) as cents
    from placed
    where cost_source is null or cost_source = 'listing'
  )
  update public.sales s set
    cost_of_goods = c.cents / 100.0,
    cost_source = 'listing',
    listing_cost_id = c.alloc_id
  from costed c
  where s.id = c.sale_id and s.user_id = v_user
    and (s.cost_of_goods, s.cost_source, s.listing_cost_id)
      is distinct from (c.cents / 100.0, 'listing'::text, c.alloc_id);
  get diagnostics v_changed = row_count;

  -- A cost that was removed or moved to another listing no longer applies.
  update public.sales s set cost_of_goods = 0, cost_source = null, listing_cost_id = null
  where s.user_id = v_user and s.cost_source = 'listing' and s.item_id is null
    and (p_item_ids is null or s.ebay_item_id = any (p_item_ids) or s.listing_cost_id is null)
    and not exists (
      select 1 from public.ebay_listing_costs c
      where c.id = s.listing_cost_id and c.ebay_item_id = s.ebay_item_id
    );
  get diagnostics v_cleared = row_count;

  return v_changed + v_cleared;
end $$;

revoke execute on function public.ebay_apply_listing_costs(text[], uuid) from public, anon;
grant execute on function public.ebay_apply_listing_costs(text[], uuid) to authenticated, service_role;

-- Each listing's cost, with how much of it has sold and what's left.
create or replace view public.ebay_listing_cost_status with (security_invoker = true) as
select c.id, c.user_id, c.ebay_item_id, c.environment, c.purchase_id, c.quantity, c.cost, c.title,
  c.listed_at, c.est_fees, c.est_postage, c.est_buyer_postage, c.est_packaging, c.est_ads,
  c.created_at, c.updated_at,
  coalesce(u.units, 0)::integer as units_sold,
  greatest(c.quantity - coalesce(u.units, 0), 0)::integer as units_left,
  (round(c.cost * 100)::bigint
    - public.listing_units_cost(round(c.cost * 100)::bigint, c.quantity, 0, least(coalesce(u.units, 0), c.quantity)::integer)
  ) as cents_left,
  p.purchased_on, p.source as purchase_source, p.description as purchase_description,
  p.total_cost as purchase_total, p.ebay_item_id as purchase_from_item,
  p.notes as purchase_notes, p.receipt_path as purchase_receipt_path,
  (select count(*) from public.sales s
    where s.user_id = c.user_id and s.ebay_item_id = c.ebay_item_id and s.cost_source = 'manual')::integer
    as manual_cost_sales
from public.ebay_listing_costs c
join public.purchases p on p.id = c.purchase_id
left join lateral (
  select sum(public.sale_units(s.quantity, s.sale_price, s.shipping_charged, s.refunded)) as units
  from public.sales s
  where s.user_id = c.user_id and s.ebay_item_id = c.ebay_item_id and s.item_id is null
) u on true;
grant select on public.ebay_listing_cost_status to authenticated;

-- How much of each purchase is assigned to listings and old stock items.
create or replace view public.purchase_assignments with (security_invoker = true) as
select p.id as purchase_id, p.user_id, p.total_cost,
  coalesce((select sum(c.cost) from public.ebay_listing_costs c where c.purchase_id = p.id), 0) as to_listings,
  coalesce((select sum(i.cost) from public.items i where i.purchase_id = p.id), 0) as to_items,
  (select count(*) from public.ebay_listing_costs c where c.purchase_id = p.id) as listing_count
from public.purchases p;
grant select on public.purchase_assignments to authenticated;

-- Records what you paid for a listing, all at once: either a new purchase
-- (or the one this listing made before, updated) or part of an existing
-- purchase. Sending the same request again changes nothing.
--   p: {item_id, request_id, quantity, cost, purchase_id | new_purchase:{...},
--       replace_manual, est_fees, est_postage, est_buyer_postage, est_packaging, est_ads}
create or replace function public.ebay_save_listing_cost(p jsonb)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_item text := p ->> 'item_id';
  v_request uuid := nullif(p ->> 'request_id', '')::uuid;
  v_qty integer := (p ->> 'quantity')::integer;
  v_cost numeric(12, 2) := (p ->> 'cost')::numeric;
  v_purchase uuid := nullif(p ->> 'purchase_id', '')::uuid;
  v_new jsonb := p -> 'new_purchase';
  v_env text;
  v_ebay_user text;
  v_title text;
  v_started timestamptz;
  v_listed boolean;
  v_old public.ebay_listing_costs;
  v_has_old boolean;
  v_old_own boolean := false;
  v_receipt text;
  v_new_total numeric(12, 2);
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Not signed in';
  end if;
  if v_item is null or v_item !~ '^[0-9]{1,20}$' then
    raise exception 'Unknown eBay listing';
  end if;
  if v_qty is null or v_qty < 1 or v_qty > 100000 then
    raise exception 'The quantity needs to be at least 1';
  end if;
  if v_cost is null or v_cost < 0 or v_cost <> round(v_cost, 2) then
    raise exception 'The cost needs to be an amount of 0 or more';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('listing-costs:' || v_user::text, 0));

  -- The same save sent twice (a double tap or a retry): already done.
  if v_request is not null then
    select id into v_id from public.ebay_listing_costs where user_id = v_user and request_id = v_request;
    if found then
      return v_id;
    end if;
  end if;

  select environment, ebay_user_id into v_env, v_ebay_user from public.ebay_connections where user_id = v_user;
  select title, started_at into v_title, v_started from public.ebay_listings
    where user_id = v_user and item_id = v_item;
  v_listed := found;
  select * into v_old from public.ebay_listing_costs
    where user_id = v_user and ebay_item_id = v_item and variation_key = '' for update;
  v_has_old := found;
  if not v_listed and not v_has_old then
    raise exception 'Unknown eBay listing';
  end if;
  if v_has_old then
    select exists (select 1 from public.purchases where id = v_old.purchase_id and ebay_item_id = v_item)
      into v_old_own;
  end if;

  if v_new is not null and jsonb_typeof(v_new) = 'object' then
    v_receipt := nullif(v_new ->> 'receipt_path', '');
    v_new_total := (v_new ->> 'total_cost')::numeric;
    if v_new_total is null or v_new_total < v_cost or v_new_total <> round(v_new_total, 2) then
      raise exception 'The purchase total needs to be at least the cost';
    end if;
    if v_receipt is not null and v_receipt not like v_user::text || '/%' then
      raise exception 'Receipt not found';
    end if;
    if v_old_own then
      -- Editing the purchase this listing made before.
      v_purchase := v_old.purchase_id;
      update public.purchases set
        purchased_on = coalesce((v_new ->> 'purchased_on')::date, purchased_on),
        source = left(coalesce(v_new ->> 'source', source), 200),
        description = left(coalesce(nullif(v_new ->> 'description', ''), description), 300),
        -- Raised now if needed; set exactly once this listing's share is saved.
        total_cost = greatest(total_cost, v_new_total),
        notes = left(coalesce(v_new ->> 'notes', notes), 2000),
        receipt_path = coalesce(v_receipt, receipt_path)
      where id = v_purchase and user_id = v_user;
    else
      insert into public.purchases (
        user_id, purchased_on, source, description, total_cost, notes, receipt_path, ebay_item_id, client_request_id
      ) values (
        v_user,
        coalesce((v_new ->> 'purchased_on')::date, current_date),
        left(coalesce(v_new ->> 'source', ''), 200),
        left(coalesce(nullif(v_new ->> 'description', ''), v_title, v_old.title, 'eBay item ' || v_item), 300),
        v_new_total,
        left(coalesce(v_new ->> 'notes', ''), 2000),
        v_receipt,
        v_item,
        v_request
      )
      returning id into v_purchase;
    end if;
  elsif v_purchase is null then
    raise exception 'Choose a purchase';
  elsif not exists (select 1 from public.purchases where id = v_purchase and user_id = v_user) then
    raise exception 'Purchase not found';
  end if;

  if v_has_old then
    update public.ebay_listing_costs set
      purchase_id = v_purchase,
      quantity = v_qty,
      cost = v_cost,
      title = coalesce(nullif(v_title, ''), title),
      listed_at = coalesce(listed_at, v_started),
      est_fees = (p ->> 'est_fees')::numeric,
      est_postage = (p ->> 'est_postage')::numeric,
      est_buyer_postage = (p ->> 'est_buyer_postage')::numeric,
      est_packaging = (p ->> 'est_packaging')::numeric,
      est_ads = (p ->> 'est_ads')::numeric,
      request_id = v_request
    where id = v_old.id
    returning id into v_id;
    -- The purchase this listing made before isn't needed now: remove it so it isn't counted twice.
    if v_old_own and v_old.purchase_id <> v_purchase
       and not exists (select 1 from public.ebay_listing_costs where purchase_id = v_old.purchase_id)
       and not exists (select 1 from public.items where purchase_id = v_old.purchase_id) then
      delete from public.purchases where id = v_old.purchase_id and user_id = v_user;
    end if;
  else
    insert into public.ebay_listing_costs (
      user_id, environment, ebay_user_id, ebay_item_id, purchase_id, quantity, cost, title, listed_at,
      est_fees, est_postage, est_buyer_postage, est_packaging, est_ads, request_id
    ) values (
      v_user, coalesce(v_env, 'production'), v_ebay_user, v_item, v_purchase, v_qty, v_cost,
      coalesce(v_title, ''), v_started,
      (p ->> 'est_fees')::numeric, (p ->> 'est_postage')::numeric, (p ->> 'est_buyer_postage')::numeric,
      (p ->> 'est_packaging')::numeric, (p ->> 'est_ads')::numeric, v_request
    )
    returning id into v_id;
  end if;

  if v_old_own and v_new_total is not null then
    update public.purchases set total_cost = v_new_total
      where id = v_purchase and user_id = v_user and total_cost <> v_new_total;
  end if;

  -- Only when you ask: sales of this item you'd given a cost by hand take this one instead.
  if coalesce((p ->> 'replace_manual')::boolean, false) then
    update public.sales set cost_source = null
      where user_id = v_user and ebay_item_id = v_item and item_id is null and cost_source = 'manual';
  end if;

  perform public.ebay_apply_listing_costs(array[v_item], v_user);
  return v_id;
end $$;

revoke execute on function public.ebay_save_listing_cost(jsonb) from public, anon;
grant execute on function public.ebay_save_listing_cost(jsonb) to authenticated;

-- Takes a cost off a listing. Refused once any of it has sold: change the
-- cost instead, so sales keep theirs.
create or replace function public.ebay_remove_listing_cost(p_item_id text)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_old public.ebay_listing_costs;
begin
  if v_user is null then
    raise exception 'Not signed in';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('listing-costs:' || v_user::text, 0));
  select * into v_old from public.ebay_listing_costs
    where user_id = v_user and ebay_item_id = p_item_id and variation_key = '' for update;
  if not found then
    return;
  end if;
  if exists (
    select 1 from public.sales s
    where s.user_id = v_user and s.ebay_item_id = p_item_id and s.item_id is null
      and public.sale_units(s.quantity, s.sale_price, s.shipping_charged, s.refunded) > 0
  ) then
    raise exception 'Some of this has sold, so its cost can''t be removed. Change the cost instead.'
      using errcode = 'P0001', hint = 'already_sold';
  end if;
  delete from public.ebay_listing_costs where id = v_old.id;
  if exists (select 1 from public.purchases where id = v_old.purchase_id and ebay_item_id = p_item_id)
     and not exists (select 1 from public.ebay_listing_costs where purchase_id = v_old.purchase_id)
     and not exists (select 1 from public.items where purchase_id = v_old.purchase_id) then
    delete from public.purchases where id = v_old.purchase_id and user_id = v_user;
  end if;
  perform public.ebay_apply_listing_costs(array[p_item_id], v_user);
end $$;

revoke execute on function public.ebay_remove_listing_cost(text) from public, anon;
grant execute on function public.ebay_remove_listing_cost(text) to authenticated;

-- Relisted: moves what hasn't sold from an old listing's cost to the new
-- listing. Units that sold stay with the old listing so their sales keep
-- their cost. No second purchase is made.
create or replace function public.ebay_move_listing_cost(p_from_item text, p_to_item text)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_from public.ebay_listing_costs;
  v_title text;
  v_sold integer;
  v_cents bigint;
  v_sold_cents bigint;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Not signed in';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('listing-costs:' || v_user::text, 0));
  select * into v_from from public.ebay_listing_costs
    where user_id = v_user and ebay_item_id = p_from_item and variation_key = '' for update;
  if not found then
    raise exception 'That listing has no cost to move';
  end if;
  select title into v_title from public.ebay_listings where user_id = v_user and item_id = p_to_item;
  if not found then
    raise exception 'Unknown eBay listing';
  end if;
  if exists (select 1 from public.ebay_listing_costs where user_id = v_user and ebay_item_id = p_to_item) then
    raise exception 'That listing already has a cost';
  end if;

  select coalesce(sum(public.sale_units(s.quantity, s.sale_price, s.shipping_charged, s.refunded)), 0)
    into v_sold
  from public.sales s
  where s.user_id = v_user and s.ebay_item_id = p_from_item and s.item_id is null;
  if v_sold >= v_from.quantity then
    raise exception 'Every unit of that listing has sold, so there''s nothing left to move';
  end if;

  if v_sold = 0 then
    update public.ebay_listing_costs set ebay_item_id = p_to_item, title = v_title
      where id = v_from.id returning id into v_id;
    update public.purchases set ebay_item_id = p_to_item
      where id = v_from.purchase_id and user_id = v_user and ebay_item_id = p_from_item;
  else
    v_cents := round(v_from.cost * 100)::bigint;
    v_sold_cents := public.listing_units_cost(v_cents, v_from.quantity, 0, v_sold);
    update public.ebay_listing_costs set quantity = v_sold, cost = v_sold_cents / 100.0
      where id = v_from.id;
    insert into public.ebay_listing_costs (
      user_id, environment, ebay_user_id, ebay_item_id, purchase_id, quantity, cost, title, listed_at,
      est_fees, est_postage, est_buyer_postage, est_packaging, est_ads
    ) values (
      v_user, v_from.environment, v_from.ebay_user_id, p_to_item, v_from.purchase_id,
      v_from.quantity - v_sold, (v_cents - v_sold_cents) / 100.0, v_title, v_from.listed_at,
      v_from.est_fees, v_from.est_postage, v_from.est_buyer_postage, v_from.est_packaging, v_from.est_ads
    )
    returning id into v_id;
  end if;

  perform public.ebay_apply_listing_costs(array[p_from_item, p_to_item], v_user);
  return v_id;
end $$;

revoke execute on function public.ebay_move_listing_cost(text, text) from public, anon;
grant execute on function public.ebay_move_listing_cost(text, text) to authenticated;

-- eBay import, as before, now also keeping each order line's quantity and
-- giving new sales the cost recorded for their listing.
create or replace function public.ebay_import_sales(p_sales jsonb, p_user uuid default null)
returns table (added integer, updated integer)
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := coalesce(p_user, auth.uid());
  v_added integer := 0;
  v_updated integer := 0;
begin
  if v_user is null then
    raise exception 'Not signed in';
  end if;
  -- Only the site's background sync (with the secret key) may act for someone else.
  if v_user is distinct from auth.uid() and current_user <> 'service_role' then
    raise exception 'Not allowed';
  end if;

  update public.sales s set
    sold_on = r.sold_on,
    ebay_order_id = r.ebay_order_id,
    ebay_item_id = r.ebay_item_id,
    sale_price = r.sale_price,
    shipping_charged = r.shipping_charged,
    fees = coalesce(r.fees, s.fees),
    refunded = r.refunded,
    quantity = coalesce(r.quantity, s.quantity)
  from jsonb_to_recordset(p_sales) as r(
    ebay_order_id text, ebay_line_item_id text, ebay_item_id text, sold_on date, title text,
    sale_price numeric, shipping_charged numeric, fees numeric, refunded numeric, skip_if_new boolean,
    quantity integer
  )
  where s.user_id = v_user
    and s.ebay_line_item_id = r.ebay_line_item_id
    and (s.sold_on, s.ebay_order_id, s.ebay_item_id, s.sale_price, s.shipping_charged, s.fees, s.refunded, s.quantity)
      is distinct from
        (r.sold_on, r.ebay_order_id, r.ebay_item_id, r.sale_price, r.shipping_charged,
         coalesce(r.fees, s.fees), r.refunded, coalesce(r.quantity, s.quantity));
  get diagnostics v_updated = row_count;

  insert into public.sales (
    user_id, channel, sold_on, title, ebay_order_id, ebay_line_item_id, ebay_item_id,
    sale_price, shipping_charged, fees, refunded, quantity
  )
  select v_user, 'ebay', r.sold_on, left(coalesce(nullif(trim(r.title), ''), 'eBay sale'), 200),
    r.ebay_order_id, r.ebay_line_item_id, r.ebay_item_id,
    r.sale_price, r.shipping_charged, coalesce(r.fees, 0), r.refunded,
    case when r.quantity > 0 then r.quantity end
  from jsonb_to_recordset(p_sales) as r(
    ebay_order_id text, ebay_line_item_id text, ebay_item_id text, sold_on date, title text,
    sale_price numeric, shipping_charged numeric, fees numeric, refunded numeric, skip_if_new boolean,
    quantity integer
  )
  where not coalesce(r.skip_if_new, false)
    and r.ebay_line_item_id is not null
    and not exists (
      select 1 from public.sales s
      where s.user_id = v_user and s.ebay_line_item_id = r.ebay_line_item_id
    )
  on conflict do nothing;
  get diagnostics v_added = row_count;

  -- Give sales of listings with a recorded cost their share of it.
  if v_added + v_updated > 0 then
    perform public.ebay_apply_listing_costs(
      array(select distinct r.ebay_item_id from jsonb_to_recordset(p_sales) as r(ebay_item_id text)
            where r.ebay_item_id is not null),
      v_user
    );
  end if;

  return query select v_added, v_updated;
end $$;

revoke execute on function public.ebay_import_sales(jsonb, uuid) from public, anon;
grant execute on function public.ebay_import_sales(jsonb, uuid) to authenticated, service_role;
