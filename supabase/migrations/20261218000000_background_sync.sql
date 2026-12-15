-- ---------------------------------------------------------------------------
-- Background sync: every 10 minutes your database asks the site to check
-- eBay, so sales come in even when nobody has the site open
-- ---------------------------------------------------------------------------

-- The time zone you use the site in, so sales brought in by the background
-- check get the same dates as ones you check yourself.
alter table public.ebay_connections add column if not exists time_zone text;

-- Shared between the database and the site, out of reach of the website's
-- API (only the "public" schema is reachable from outside).
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.background_sync (
  id boolean primary key default true check (id),
  -- A random password the database sends with each call, so nobody else can
  -- make the site run a check.
  token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  -- The address to call. The site fills this in itself.
  url text,
  registered_at timestamptz,
  -- When the database last called the site, and when the site last answered.
  last_called_at timestamptz,
  last_run_at timestamptz
);
insert into private.background_sync (id) values (true) on conflict (id) do nothing;
revoke all on private.background_sync from public, anon, authenticated;

-- The site (using its secret key) says where to call it, and reads back
-- whether the schedule is set up.
create or replace function public.background_sync_register(p_url text)
returns table (
  site_url text,
  scheduled boolean,
  cron_available boolean,
  last_called_at timestamptz,
  last_run_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
declare
  v_cron boolean := to_regclass('cron.job') is not null;
  v_scheduled boolean := false;
begin
  if nullif(trim(p_url), '') is not null then
    update private.background_sync b set url = p_url, registered_at = now()
    where b.id and b.url is distinct from p_url;
  end if;
  if v_cron then
    execute 'select exists (select 1 from cron.job where jobname = $1 and active)'
      into v_scheduled using 'resale-ledger-ebay-sync';
  end if;
  return query
    select b.url, v_scheduled, v_cron, b.last_called_at, b.last_run_at
    from private.background_sync b where b.id;
end $$;

-- The site checks the password on each call from the database.
create or replace function public.background_sync_check(p_token text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_ok boolean;
begin
  select coalesce(p_token, '') = b.token into v_ok from private.background_sync b where b.id;
  if coalesce(v_ok, false) then
    update private.background_sync b set last_run_at = now() where b.id;
  end if;
  return coalesce(v_ok, false);
end $$;

revoke execute on function public.background_sync_register(text) from public, anon, authenticated;
revoke execute on function public.background_sync_check(text) from public, anon, authenticated;
grant execute on function public.background_sync_register(text) to service_role;
grant execute on function public.background_sync_check(text) to service_role;

-- What the schedule runs: calls the site, if it has said where it is and
-- someone has eBay connected.
create or replace function private.ebay_background_sync()
returns void
language plpgsql set search_path = '' as $$
declare
  r private.background_sync;
begin
  select * into r from private.background_sync b where b.id;
  if r.url is null or to_regnamespace('net') is null then
    return;
  end if;
  if not exists (select 1 from public.ebay_connections c where not c.needs_reconnect) then
    return;
  end if;
  perform net.http_post(
    url := r.url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || r.token, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  update private.background_sync b set last_called_at = now() where b.id;
end $$;
revoke execute on function private.ebay_background_sync() from public;

-- Turn on Supabase's Cron (pg_cron) and web requests from the database
-- (pg_net), then run the check every 10 minutes. If Supabase won't let this
-- script turn them on, the rest of the setup still works: turn on Cron under
-- Integrations in Supabase, then run the script again.
do $$
begin
  begin
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron with schema pg_catalog;
  exception when others then
    raise notice 'Background sync is not on yet: %. In Supabase, open Integrations, turn on Cron, then run this script again.', sqlerrm;
    return;
  end;
  perform cron.schedule('resale-ledger-ebay-sync', '*/10 * * * *', 'select private.ebay_background_sync()');
end $$;
