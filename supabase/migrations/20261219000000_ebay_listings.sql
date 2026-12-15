-- ---------------------------------------------------------------------------
-- eBay listings: a copy of what you have for sale on eBay right now, for the
-- Listings tab
-- ---------------------------------------------------------------------------

alter table public.ebay_connections
  -- When your listings were last fully copied from eBay.
  add column if not exists listings_synced_at timestamptz,
  add column if not exists listings_error text,
  -- A copy in progress: when it started and the next page of listings to
  -- fetch. Lots of listings are copied a few pages at a time.
  add column if not exists listings_pass_started_at timestamptz,
  add column if not exists listings_next_page integer;

-- Each active listing, as eBay last described it. Removed when it ends or
-- sells out, and when you disconnect eBay.
create table if not exists public.ebay_listings (
  user_id uuid not null default auth.uid() references public.ebay_connections (user_id) on delete cascade,
  -- eBay's item number.
  item_id text not null,
  title text not null,
  -- The Buy It Now price, or an auction's current bid.
  price numeric(12, 2),
  currency text,
  quantity_available integer,
  quantity_sold integer,
  watchers integer,
  bids integer,
  -- eBay's listing type: FixedPriceItem, StoresFixedPrice or Chinese (an auction).
  listing_type text,
  started_at timestamptz,
  ends_at timestamptz,
  url text,
  image_url text,
  sku text,
  -- When the site last saw it on eBay.
  seen_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

alter table public.ebay_listings enable row level security;
grant select, insert, update, delete on public.ebay_listings to authenticated;
drop policy if exists "Own eBay listings" on public.ebay_listings;
create policy "Own eBay listings" on public.ebay_listings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Saves a page of listings from eBay. A copy can take a few calls: each one
-- passes when the copy started (p_pass_started) and the next page to fetch,
-- or null for the last page. After the last page, listings that weren't seen
-- since the copy started (ended or sold) are removed. Returns how many
-- listings are new or changed, and how many were removed. p_user is for the
-- site's background sync, as with ebay_import_sales.
create or replace function public.ebay_save_listings(
  p_listings jsonb,
  p_pass_started timestamptz,
  p_next_page integer default null,
  p_user uuid default null
)
returns table (changed integer, removed integer)
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := coalesce(p_user, auth.uid());
  v_changed integer := 0;
  v_removed integer := 0;
begin
  if v_user is null then
    raise exception 'Not signed in';
  end if;
  -- Only the site's background sync (with the secret key) may act for someone else.
  if v_user is distinct from auth.uid() and current_user <> 'service_role' then
    raise exception 'Not allowed';
  end if;
  if p_pass_started is null then
    raise exception 'p_pass_started is required';
  end if;

  -- One statement, so "changed" is counted against the listings as they were.
  with incoming as (
    select distinct on (r.item_id)
      r.item_id, left(r.title, 300) as title, r.price::numeric(12, 2) as price,
      left(r.currency, 3) as currency, r.quantity_available, r.quantity_sold, r.watchers, r.bids,
      left(r.listing_type, 40) as listing_type, r.started_at, r.ends_at,
      left(r.url, 500) as url, left(r.image_url, 500) as image_url, left(r.sku, 100) as sku
    from jsonb_to_recordset(coalesce(p_listings, '[]'::jsonb)) as r(
      item_id text, title text, price numeric, currency text, quantity_available integer,
      quantity_sold integer, watchers integer, bids integer, listing_type text,
      started_at timestamptz, ends_at timestamptz, url text, image_url text, sku text
    )
    where r.item_id is not null and r.title is not null
    order by r.item_id
  ),
  saved as (
    insert into public.ebay_listings as l (
      user_id, item_id, title, price, currency, quantity_available, quantity_sold, watchers,
      bids, listing_type, started_at, ends_at, url, image_url, sku, seen_at
    )
    select v_user, i.item_id, i.title, i.price, i.currency, i.quantity_available,
      i.quantity_sold, i.watchers, i.bids, i.listing_type, i.started_at, i.ends_at, i.url,
      i.image_url, i.sku, p_pass_started
    from incoming i
    on conflict (user_id, item_id) do update set
      title = excluded.title,
      price = excluded.price,
      currency = excluded.currency,
      quantity_available = excluded.quantity_available,
      quantity_sold = excluded.quantity_sold,
      watchers = excluded.watchers,
      bids = excluded.bids,
      listing_type = excluded.listing_type,
      started_at = excluded.started_at,
      ends_at = excluded.ends_at,
      url = excluded.url,
      image_url = excluded.image_url,
      sku = excluded.sku,
      seen_at = greatest(l.seen_at, excluded.seen_at)
    returning 1
  )
  select count(*) into v_changed
  from incoming i
  left join public.ebay_listings l on l.user_id = v_user and l.item_id = i.item_id
  -- (The end time isn't compared: a listing that renews each month gets a
  -- new one without anything you'd notice changing.)
  where l.item_id is null
    or (l.title, l.price, l.currency, l.quantity_available, l.quantity_sold, l.watchers, l.bids,
        l.listing_type, l.started_at, l.url, l.image_url, l.sku)
      is distinct from
       (i.title, i.price, i.currency, i.quantity_available, i.quantity_sold, i.watchers, i.bids,
        i.listing_type, i.started_at, i.url, i.image_url, i.sku);

  if p_next_page is null then
    delete from public.ebay_listings l where l.user_id = v_user and l.seen_at < p_pass_started;
    get diagnostics v_removed = row_count;
    update public.ebay_connections set
      listings_synced_at = now(),
      listings_error = null,
      listings_pass_started_at = null,
      listings_next_page = null
    where user_id = v_user;
  else
    update public.ebay_connections set
      listings_pass_started_at = p_pass_started,
      listings_next_page = p_next_page
    where user_id = v_user;
  end if;

  return query select v_changed, v_removed;
end $$;

revoke execute on function public.ebay_save_listings(jsonb, timestamptz, integer, uuid) from public, anon;
grant execute on function public.ebay_save_listings(jsonb, timestamptz, integer, uuid) to authenticated, service_role;
