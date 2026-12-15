-- ---------------------------------------------------------------------------
-- eBay postage labels: fills in "Postage paid" from labels bought on eBay
-- ---------------------------------------------------------------------------

alter table public.ebay_connections
  -- The eBay permissions you agreed to, separated by spaces. Empty means the
  -- original two (orders and username), from before postage costs came in.
  add column if not exists scopes text,
  -- The eBay site your account is registered on, e.g. EBAY_AU.
  add column if not exists marketplace_id text,
  -- Postage labels are fetched from eBay's money records up to here.
  add column if not exists postage_synced_through timestamptz,
  add column if not exists postage_error text,
  -- eBay asks for signed requests to money records for some sellers (UK and
  -- EU). The site's signing key, made only when eBay asks for it. The
  -- private key is encrypted like the tokens.
  add column if not exists sign_finances boolean not null default false,
  add column if not exists signing_key_id text,
  add column if not exists signing_private_key text,
  add column if not exists signing_jwe text,
  add column if not exists signing_key_expires_at timestamptz;

-- What eBay's labels add up to for each imported sale line, the last time
-- the site set "Postage paid" from them. If you change "Postage paid", your
-- figure stays until eBay's changes (a label is cancelled, or another bought).
alter table public.sales add column if not exists postage_from_ebay numeric(12, 2);

-- Postage label charges (and refunds for cancelled labels) from eBay.
create table if not exists public.ebay_postage_labels (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- eBay's transaction ID, whether it's a charge or refund, and when.
  label_key text not null,
  transaction_id text not null,
  ebay_order_id text not null,
  -- Positive for a charge, negative for a refund.
  amount numeric(12, 2) not null,
  transacted_at timestamptz not null,
  memo text,
  primary key (user_id, label_key)
);
create index if not exists ebay_postage_labels_order on public.ebay_postage_labels (user_id, ebay_order_id);

alter table public.ebay_postage_labels enable row level security;
grant select, insert, update, delete on public.ebay_postage_labels to authenticated;
drop policy if exists "Own postage labels" on public.ebay_postage_labels;
create policy "Own postage labels" on public.ebay_postage_labels for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Saves postage labels from eBay, then sets "Postage paid" on each imported
-- sale whose order has labels. An order's labels are split across its lines
-- by what each line sold for. A sale is only changed when eBay's figure is
-- new or has changed, so your own edits stay. p_user is for the site's
-- background sync, as with ebay_import_sales.
drop function if exists public.ebay_save_postage(jsonb);
create or replace function public.ebay_save_postage(
  p_labels jsonb default '[]'::jsonb,
  p_user uuid default null
)
returns table (saved integer, updated integer)
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := coalesce(p_user, auth.uid());
  v_saved integer := 0;
  v_updated integer := 0;
begin
  if v_user is null then
    raise exception 'Not signed in';
  end if;
  -- Only the site's background sync (with the secret key) may act for someone else.
  if v_user is distinct from auth.uid() and current_user <> 'service_role' then
    raise exception 'Not allowed';
  end if;

  insert into public.ebay_postage_labels as l (
    user_id, label_key, transaction_id, ebay_order_id, amount, transacted_at, memo
  )
  select distinct on (r.label_key)
    v_user, r.label_key, r.transaction_id, r.ebay_order_id, r.amount, r.transacted_at, left(r.memo, 500)
  from jsonb_to_recordset(coalesce(p_labels, '[]'::jsonb)) as r(
    label_key text, transaction_id text, ebay_order_id text, amount numeric,
    transacted_at timestamptz, memo text
  )
  where r.label_key is not null and r.transaction_id is not null and r.ebay_order_id is not null
    and r.amount is not null and r.transacted_at is not null
  order by r.label_key
  on conflict (user_id, label_key) do update set
    transaction_id = excluded.transaction_id,
    ebay_order_id = excluded.ebay_order_id,
    amount = excluded.amount,
    transacted_at = excluded.transacted_at,
    memo = excluded.memo
  where (l.transaction_id, l.ebay_order_id, l.amount, l.transacted_at, l.memo)
    is distinct from
      (excluded.transaction_id, excluded.ebay_order_id, excluded.amount, excluded.transacted_at, excluded.memo);
  get diagnostics v_saved = row_count;

  with totals as (
    select l.ebay_order_id, greatest(round(sum(l.amount) * 100), 0)::bigint as cents
    from public.ebay_postage_labels l
    where l.user_id = v_user
    group by l.ebay_order_id
  ),
  lines as (
    select s.id, s.ebay_order_id, t.cents,
      greatest(round((s.sale_price + s.shipping_charged) * 100), 0)::bigint as weight,
      row_number() over (partition by s.ebay_order_id order by s.ebay_line_item_id, s.id) as n,
      count(*) over (partition by s.ebay_order_id) as line_count
    from public.sales s
    join totals t on t.ebay_order_id = s.ebay_order_id
    where s.user_id = v_user and s.ebay_line_item_id is not null
  ),
  weighted as (
    select lines.*, sum(weight) over (partition by ebay_order_id) as total_weight
    from lines
  ),
  parts as (
    select id, ebay_order_id, n, cents,
      case when total_weight > 0 then floor(cents * weight / total_weight)::bigint
           else (cents / line_count)::bigint end as part
    from weighted
  ),
  shares as (
    -- Any cent left over from rounding goes on the order's first line.
    select id,
      ((part + case when n = 1 then cents - sum(part) over (partition by ebay_order_id) else 0 end)
        / 100.0)::numeric(12, 2) as share
    from parts
  )
  update public.sales s set shipping_cost = sh.share, postage_from_ebay = sh.share
  from shares sh
  where s.id = sh.id and s.user_id = v_user
    and s.postage_from_ebay is distinct from sh.share
    -- A label cancelled before it was ever used leaves your own figure alone.
    and not (s.postage_from_ebay is null and sh.share = 0);
  get diagnostics v_updated = row_count;

  return query select v_saved, v_updated;
end $$;

revoke execute on function public.ebay_save_postage(jsonb, uuid) from public, anon;
grant execute on function public.ebay_save_postage(jsonb, uuid) to authenticated, service_role;
