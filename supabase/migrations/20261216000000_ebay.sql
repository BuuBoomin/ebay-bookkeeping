-- ---------------------------------------------------------------------------
-- eBay connection: brings your eBay orders in as sales
-- ---------------------------------------------------------------------------

-- One row per user who has connected eBay. The tokens are encrypted by the
-- website before they're stored, with a key only the website has.
create table if not exists public.ebay_connections (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  environment text not null default 'production' check (environment in ('production', 'sandbox')),
  ebay_user_id text,
  ebay_username text,
  refresh_token text not null,
  refresh_token_expires_at timestamptz,
  access_token text,
  access_token_expires_at timestamptz,
  -- The currency your eBay orders are paid in.
  currency text,
  connected_at timestamptz not null default now(),
  -- First import: orders created from backfill_from, fetched in chunks.
  backfill_from timestamptz,
  backfill_started_at timestamptz,
  backfill_done_through timestamptz,
  -- After that, orders changed since synced_through.
  synced_through timestamptz,
  sync_started_at timestamptz,
  last_synced_at timestamptz,
  last_error text,
  needs_reconnect boolean not null default false
);

alter table public.ebay_connections enable row level security;
grant select, insert, update, delete on public.ebay_connections to authenticated;
drop policy if exists "Own eBay connection" on public.ebay_connections;
create policy "Own eBay connection" on public.ebay_connections for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- The eBay item number of an imported sale.
alter table public.sales add column if not exists ebay_item_id text;

-- Adds new eBay order lines as sales and updates ones already imported.
-- Only eBay's own figures are updated: your title, notes, postage cost and
-- linked stock item are left as you set them. p_user is for the site's
-- background sync; signed-in users can only import their own sales.
drop function if exists public.ebay_import_sales(jsonb);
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
    refunded = r.refunded
  from jsonb_to_recordset(p_sales) as r(
    ebay_order_id text, ebay_line_item_id text, ebay_item_id text, sold_on date, title text,
    sale_price numeric, shipping_charged numeric, fees numeric, refunded numeric, skip_if_new boolean
  )
  where s.user_id = v_user
    and s.ebay_line_item_id = r.ebay_line_item_id
    and (s.sold_on, s.ebay_order_id, s.ebay_item_id, s.sale_price, s.shipping_charged, s.fees, s.refunded)
      is distinct from
        (r.sold_on, r.ebay_order_id, r.ebay_item_id, r.sale_price, r.shipping_charged,
         coalesce(r.fees, s.fees), r.refunded);
  get diagnostics v_updated = row_count;

  insert into public.sales (
    user_id, channel, sold_on, title, ebay_order_id, ebay_line_item_id, ebay_item_id,
    sale_price, shipping_charged, fees, refunded
  )
  select v_user, 'ebay', r.sold_on, left(coalesce(nullif(trim(r.title), ''), 'eBay sale'), 200),
    r.ebay_order_id, r.ebay_line_item_id, r.ebay_item_id,
    r.sale_price, r.shipping_charged, coalesce(r.fees, 0), r.refunded
  from jsonb_to_recordset(p_sales) as r(
    ebay_order_id text, ebay_line_item_id text, ebay_item_id text, sold_on date, title text,
    sale_price numeric, shipping_charged numeric, fees numeric, refunded numeric, skip_if_new boolean
  )
  where not coalesce(r.skip_if_new, false)
    and r.ebay_line_item_id is not null
    and not exists (
      select 1 from public.sales s
      where s.user_id = v_user and s.ebay_line_item_id = r.ebay_line_item_id
    )
  on conflict do nothing;
  get diagnostics v_added = row_count;

  return query select v_added, v_updated;
end $$;

revoke execute on function public.ebay_import_sales(jsonb, uuid) from public, anon;
grant execute on function public.ebay_import_sales(jsonb, uuid) to authenticated, service_role;
