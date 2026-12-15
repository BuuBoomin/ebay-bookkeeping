import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { explainDataError } from "@/lib/data-errors";
import {
  createSigningKey,
  EbayApiError,
  getEbayUser,
  getOrdersPage,
  getPostageLabelsPage,
  isPermissionError,
  isSignatureError,
} from "./api";
import {
  ebayConfig,
  type EbayConfig,
  grantedScopes,
  hasListingsAccess,
  hasPostageAccess,
} from "./config";
import { decryptToken, encryptToken } from "./crypto";
import { getActiveListingsPage } from "./listings";
import { applicationToken, EbayAuthError, refreshAccessToken } from "./oauth";
import { orderToSales, type ImportRow } from "./orders";
import { type LabelRow, transactionToLabel } from "./postage";
import type { SigningKey } from "./signature";

type FetchLike = typeof fetch;
type Connection = Database["public"]["Tables"]["ebay_connections"]["Row"];
type ConnectionUpdate = Database["public"]["Tables"]["ebay_connections"]["Update"];
type Save = (values: ConnectionUpdate) => PromiseLike<{ error: { message: string; code?: string } | null }>;

export type SyncOutcome =
  | { status: "not-configured" }
  | { status: "not-connected" }
  /** Another check is already running. */
  | { status: "busy" }
  /** Checked a moment ago. */
  | { status: "fresh"; lastSyncedAt: string }
  | { status: "reconnect"; message: string }
  | { status: "error"; message: string }
  | {
      status: "ok";
      added: number;
      updated: number;
      /** Listings that are new, changed or ended. */
      listingsChanged: number;
      /** The first import isn't finished yet: call again. */
      more: boolean;
      lastSyncedAt: string;
    };

export type SyncContext = {
  supabase: SupabaseClient<Database>;
  userId: string;
  timeZone: string;
  taxYearStartMonth: number;
  /** Your browser told the site its time zone, so save it for background checks. */
  rememberTimeZone?: boolean;
  /** Run by the background check with the secret key, acting for userId. */
  background?: boolean;
};

export type SyncOptions = {
  /** Check even if it checked a moment ago (the Sync now button). */
  force?: boolean;
  fetchImpl?: FetchLike;
  now?: Date;
  /** Stop starting new requests after this long, so a page never waits too long. */
  budgetMs?: number;
};

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Don't check again within this long unless asked. */
export const FRESH_FOR_MS = 2 * MINUTE;
/** A check that started longer ago than this has died. */
const LOCK_EXPIRES_MS = 3 * MINUTE;
/** The first import fetches orders created in chunks this long. */
const BACKFILL_CHUNK_MS = 30 * DAY;
/** eBay returns orders up to two years old. */
const MAX_HISTORY_MS = 729 * DAY;
/** Look back a little further than the last check, in case eBay's clock lags. */
const OVERLAP_MS = 15 * MINUTE;
/** Postage label records can show up a little after their date, so look back further. */
const POSTAGE_OVERLAP_MS = 3 * DAY;
/** Listings are copied again when the copy is older than this (or on Sync now). */
const LISTINGS_FRESH_MS = 5 * MINUTE;
/** A copy of listings that started longer ago than this starts again. */
const LISTINGS_PASS_EXPIRES_MS = 60 * MINUTE;

/**
 * Where the first import starts: the beginning of last tax year, so this
 * year's books and last year's are complete.
 */
export function firstImportFrom(now: Date, timeZone: string, taxYearStartMonth: number): Date {
  const local = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" })
    .formatToParts(now)
    .reduce<Record<string, string>>((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  const year = Number(local.year);
  const month = Number(local.month);
  const thisTaxYear = month >= taxYearStartMonth ? year : year - 1;
  const start = new Date(Date.UTC(thisTaxYear - 1, taxYearStartMonth - 1, 1) - DAY);
  return new Date(Math.max(start.getTime(), now.getTime() - MAX_HISTORY_MS));
}

function iso(date: Date): string {
  return date.toISOString();
}

export async function syncEbay(ctx: SyncContext, options: SyncOptions = {}): Promise<SyncOutcome> {
  const config = ebayConfig();
  if (!config) return { status: "not-configured" };
  const { supabase, userId } = ctx;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? new Date();
  const started = Date.now();
  const budgetMs = options.budgetMs ?? 40_000;
  const outOfTime = () => Date.now() - started > budgetMs;

  const { data: conn, error } = await supabase
    .from("ebay_connections")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { status: "error", message: explainDataError(error).title };
  if (!conn) return { status: "not-connected" };
  // Background checks date sales in your time zone. (Skipped quietly if the
  // database doesn't have the column yet.)
  if (ctx.rememberTimeZone && "time_zone" in conn && conn.time_zone !== ctx.timeZone) {
    await supabase.from("ebay_connections").update({ time_zone: ctx.timeZone }).eq("user_id", userId);
  }
  // Only the background check names the user; the site's own calls work on
  // a database set up before it existed.
  const asUser = ctx.background ? { p_user: userId } : {};
  if (conn.needs_reconnect) {
    return { status: "reconnect", message: conn.last_error ?? "eBay needs you to sign in again." };
  }
  const backfilling = !conn.synced_through;
  if (
    !options.force &&
    !backfilling &&
    conn.last_synced_at &&
    now.getTime() - new Date(conn.last_synced_at).getTime() < FRESH_FOR_MS
  ) {
    return { status: "fresh", lastSyncedAt: conn.last_synced_at };
  }

  // Only one check at a time.
  const { data: claimed } = await supabase
    .from("ebay_connections")
    .update({ sync_started_at: iso(now) })
    .eq("user_id", userId)
    .or(`sync_started_at.is.null,sync_started_at.lt."${iso(new Date(now.getTime() - LOCK_EXPIRES_MS))}"`)
    .select("user_id");
  if (!claimed?.length) return { status: "busy" };

  const save: Save = (values) => supabase.from("ebay_connections").update(values).eq("user_id", userId);

  try {
    let token = await accessTokenFor(conn, config, fetchImpl, save);
    let refreshed = false;
    // If eBay turns down a token that should still be good, get a new one once.
    const withToken = async <T>(call: (accessToken: string) => Promise<T>): Promise<T> => {
      try {
        return await call(token);
      } catch (err) {
        if (!(err instanceof EbayApiError && err.status === 401) || refreshed) throw err;
        refreshed = true;
        token = await accessTokenFor(conn, config, fetchImpl, save, true);
        return call(token);
      }
    };
    const ordersPage = (filter: string, offset: number) =>
      withToken((accessToken) => getOrdersPage(config, accessToken, filter, offset, fetchImpl));
    let added = 0;
    let updated = 0;
    let listingsChanged = 0;
    let currency = conn.currency;
    // eBay's money records and listings are kept per eBay site, so say which one.
    const marketplaceId = async () => {
      if (!conn.marketplace_id) {
        const user = await withToken((t) => getEbayUser(config, t, fetchImpl)).catch(() => null);
        if (user?.marketplaceId) {
          conn.marketplace_id = user.marketplaceId;
          await save({ marketplace_id: user.marketplaceId });
        }
      }
      return conn.marketplace_id;
    };

    // Returns false if it stopped early to keep the page quick.
    const importFilter = async (filter: string, canStopEarly: boolean): Promise<boolean> => {
      for (let offset = 0; ; ) {
        const page = await ordersPage(filter, offset);
        const rows: ImportRow[] = [];
        for (const order of page.orders) {
          const result = orderToSales(order, ctx.timeZone);
          rows.push(...result.rows);
          currency ??= result.currency;
        }
        if (rows.length) {
          const { data, error } = await supabase.rpc("ebay_import_sales", { p_sales: rows, ...asUser });
          if (error) throw new Error(explainDataError(error).title);
          added += data?.[0]?.added ?? 0;
          updated += data?.[0]?.updated ?? 0;
        }
        offset += page.orders.length;
        if (page.orders.length === 0 || offset >= page.total) return true;
        if (canStopEarly && outOfTime()) return false;
      }
    };

    let more = false;
    let syncedThrough = conn.synced_through ? new Date(conn.synced_through) : null;
    const from = conn.backfill_from
      ? new Date(conn.backfill_from)
      : firstImportFrom(now, ctx.timeZone, ctx.taxYearStartMonth);

    if (!syncedThrough) {
      // First import: orders created since the start of last tax year, a month at a time.
      const backfillStartedAt = conn.backfill_started_at ? new Date(conn.backfill_started_at) : now;
      if (!conn.backfill_from || !conn.backfill_started_at) {
        await save({ backfill_from: iso(from), backfill_started_at: iso(backfillStartedAt) });
      }
      let chunkStart = conn.backfill_done_through ? new Date(conn.backfill_done_through) : from;
      while (chunkStart < now) {
        if (outOfTime()) {
          more = true;
          break;
        }
        const chunkEnd = new Date(Math.min(chunkStart.getTime() + BACKFILL_CHUNK_MS, now.getTime()));
        // A chunk always finishes, so a busy month can't stall the import.
        await importFilter(`creationdate:[${iso(chunkStart)}..${iso(chunkEnd)}]`, false);
        chunkStart = chunkEnd;
        await save({ backfill_done_through: iso(chunkStart) });
      }
      if (!more) {
        // Catch anything that changed while the import ran.
        syncedThrough = backfillStartedAt;
        await save({ synced_through: iso(syncedThrough) });
      }
    }

    if (syncedThrough && !more && !outOfTime()) {
      // Orders added or changed (refunds, cancellations, fees) since the last check.
      const since = new Date(syncedThrough.getTime() - OVERLAP_MS);
      const complete = await importFilter(`lastmodifieddate:[${iso(since)}..]`, true);
      if (complete) syncedThrough = now;
      else more = true;
    } else if (syncedThrough && !more) {
      more = true;
    }

    // Postage labels bought on eBay, once the orders are in.
    if (syncedThrough && !more && hasPostageAccess(conn.scopes)) {
      if (outOfTime()) {
        more = true;
      } else {
        try {
          const postage = await syncPostage({
            conn,
            config,
            ctx,
            now,
            from,
            fetchImpl,
            withToken,
            save,
            outOfTime,
            asUser,
            marketplaceId,
          });
          updated += postage.updated;
          more = postage.more;
        } catch (err) {
          if (err instanceof EbayAuthError && err.code === "invalid_grant") throw err;
          // Orders still came in: note the problem for Settings and carry on.
          await save({ postage_error: describePostageError(err) });
        }
      }
    }

    // What's for sale on eBay right now, for the Listings tab. (Skipped on a
    // database set up before listings came in.)
    const listingsDue =
      "listings_synced_at" in conn &&
      (options.force ||
        conn.listings_next_page !== null ||
        !conn.listings_synced_at ||
        now.getTime() - new Date(conn.listings_synced_at).getTime() >= LISTINGS_FRESH_MS);
    // At least one page is copied each time, even if sales and postage took
    // all the time, so a big copy always gets somewhere.
    if (syncedThrough && !more && hasListingsAccess(conn.scopes) && listingsDue) {
      try {
        const listings = await syncListings({
          conn,
          config,
          ctx,
          now,
          fetchImpl,
          withToken,
          outOfTime,
          asUser,
          marketplaceId,
        });
        listingsChanged = listings.changed;
        more = listings.more;
      } catch (err) {
        if (err instanceof EbayAuthError && err.code === "invalid_grant") throw err;
        // Sales still came in: note the problem for the Listings tab and carry on.
        await save({ listings_error: describeListingsError(err) });
      }
    }

    const lastSyncedAt = iso(now);
    await save({
      synced_through: syncedThrough ? iso(syncedThrough) : null,
      last_synced_at: lastSyncedAt,
      last_error: null,
      currency,
      sync_started_at: null,
    });
    return { status: "ok", added, updated, listingsChanged, more, lastSyncedAt };
  } catch (err) {
    const reconnect = err instanceof EbayAuthError && err.code === "invalid_grant";
    const message = err instanceof Error ? err.message : "Something went wrong talking to eBay.";
    await save({ last_error: message, needs_reconnect: reconnect || undefined, sync_started_at: null });
    return reconnect ? { status: "reconnect", message } : { status: "error", message };
  }
}

/** A working access token, refreshed and saved when the old one is about to run out. */
async function accessTokenFor(
  conn: Connection,
  config: EbayConfig,
  fetchImpl: FetchLike,
  save: Save,
  forceRefresh = false,
): Promise<string> {
  const current = decryptToken(conn.access_token, config.clientSecret);
  const expires = conn.access_token_expires_at ? new Date(conn.access_token_expires_at).getTime() : 0;
  if (!forceRefresh && current && expires - Date.now() > 5 * MINUTE) return current;

  const refreshToken = decryptToken(conn.refresh_token, config.clientSecret);
  if (!refreshToken) {
    // Usually the Cert ID changed, so the saved sign-in can't be read.
    throw new EbayAuthError("eBay needs you to sign in again.", "invalid_grant");
  }
  const tokens = await refreshAccessToken(config, refreshToken, fetchImpl, grantedScopes(conn.scopes));
  await save({
    access_token: encryptToken(tokens.accessToken, config.clientSecret),
    access_token_expires_at: tokens.accessTokenExpiresAt.toISOString(),
  });
  return tokens.accessToken;
}

function describePostageError(err: unknown): string {
  if (isPermissionError(err)) {
    return "eBay hasn't let the site see postage charges. Tap Connect eBay again and agree to it.";
  }
  return err instanceof Error ? err.message : "Something went wrong getting postage costs from eBay.";
}

function describeListingsError(err: unknown): string {
  if (isPermissionError(err)) {
    return "eBay hasn't let the site see your listings. Tap Reconnect eBay and agree to it.";
  }
  return err instanceof Error ? err.message : "Something went wrong getting your listings from eBay.";
}

/**
 * Copies the seller's active listings from eBay, a page at a time. A copy
 * that runs out of time carries on from the next page next time; once the
 * last page is saved, listings that have ended or sold out are removed.
 * Returns how many listings are new, changed or gone, and whether it
 * stopped early.
 */
async function syncListings({
  conn,
  config,
  ctx,
  now,
  fetchImpl,
  withToken,
  outOfTime,
  asUser,
  marketplaceId: getMarketplaceId,
}: {
  conn: Connection;
  config: EbayConfig;
  ctx: SyncContext;
  now: Date;
  fetchImpl: FetchLike;
  withToken: <T>(call: (accessToken: string) => Promise<T>) => Promise<T>;
  outOfTime: () => boolean;
  asUser: { p_user?: string };
  marketplaceId: () => Promise<string | null>;
}): Promise<{ changed: number; more: boolean }> {
  const marketplaceId = await getMarketplaceId();
  const carryOn =
    conn.listings_next_page !== null &&
    conn.listings_pass_started_at !== null &&
    now.getTime() - new Date(conn.listings_pass_started_at).getTime() < LISTINGS_PASS_EXPIRES_MS;
  const passStarted = carryOn ? conn.listings_pass_started_at! : iso(now);
  let page = carryOn ? conn.listings_next_page! : 1;
  let changed = 0;

  for (;;) {
    const result = await withToken((t) =>
      getActiveListingsPage(config, t, { page, marketplaceId }, fetchImpl),
    );
    const last = page >= result.totalPages;
    const { data, error } = await ctx.supabase.rpc("ebay_save_listings", {
      p_listings: result.listings,
      p_pass_started: passStarted,
      ...(last ? {} : { p_next_page: page + 1 }),
      ...asUser,
    });
    if (error) throw new Error(explainDataError(error).title);
    changed += (data?.[0]?.changed ?? 0) + (data?.[0]?.removed ?? 0);
    if (last) return { changed, more: false };
    page += 1;
    if (outOfTime()) return { changed, more: true };
  }
}

/**
 * Fetches postage label charges (and refunds for cancelled labels) since the
 * last check and sets "Postage paid" on the sales they're for. Returns how
 * many sales changed, and whether it stopped early to keep the page quick.
 */
async function syncPostage({
  conn,
  config,
  ctx,
  now,
  from,
  fetchImpl,
  withToken,
  save,
  outOfTime,
  asUser,
  marketplaceId: getMarketplaceId,
}: {
  asUser: { p_user?: string };
  marketplaceId: () => Promise<string | null>;
  conn: Connection;
  config: EbayConfig;
  ctx: SyncContext;
  now: Date;
  /** Where the first import of orders started. */
  from: Date;
  fetchImpl: FetchLike;
  withToken: <T>(call: (accessToken: string) => Promise<T>) => Promise<T>;
  save: Save;
  outOfTime: () => boolean;
}): Promise<{ updated: number; more: boolean }> {
  const marketplaceId = await getMarketplaceId();

  const start = conn.postage_synced_through
    ? new Date(new Date(conn.postage_synced_through).getTime() - POSTAGE_OVERLAP_MS)
    : from;

  // Sign only if eBay has asked for it (sellers registered in the UK or EU).
  let signingKey = conn.sign_finances ? await signingKeyFor(conn, config, fetchImpl, save) : null;
  let triedSigning = false;
  const labelsPage = async (offset: number) => {
    const get = () =>
      withToken((t) =>
        getPostageLabelsPage(
          config,
          t,
          { from: start, to: now, offset, marketplaceId, signingKey },
          fetchImpl,
        ),
      );
    try {
      return await get();
    } catch (err) {
      if (!isSignatureError(err) || triedSigning) throw err;
      triedSigning = true;
      // A key that's already in use but turned down gets replaced.
      signingKey = await signingKeyFor(conn, config, fetchImpl, save, Boolean(signingKey));
      if (!conn.sign_finances) await save({ sign_finances: true });
      return get();
    }
  };

  let updated = 0;
  let through: Date | null = now;
  for (let offset = 0; ; ) {
    const page = await labelsPage(offset);
    const labels = page.transactions
      .map(transactionToLabel)
      .filter((row): row is LabelRow => row !== null);
    // Saved even when empty, so sales that just came in pick up labels saved earlier.
    const { data, error } = await ctx.supabase.rpc("ebay_save_postage", { p_labels: labels, ...asUser });
    if (error) throw new Error(explainDataError(error).title);
    updated += data?.[0]?.updated ?? 0;

    offset += page.transactions.length;
    if (page.transactions.length === 0 || offset >= page.total) break;
    if (outOfTime()) {
      // Carry on from the last record next time, if eBay sent them oldest first.
      const dates = page.transactions.map((t) => t.transactionDate ?? "");
      const inOrder = dates.every((d, i) => d && (i === 0 || d >= dates[i - 1]));
      through = inOrder ? new Date(dates[dates.length - 1]) : null;
      await save({
        postage_synced_through: through ? iso(through) : conn.postage_synced_through,
        postage_error: null,
      });
      return { updated, more: true };
    }
  }
  await save({ postage_synced_through: iso(now), postage_error: null });
  return { updated, more: false };
}

/**
 * The site's key for signing requests, made with eBay's Key Management API
 * the first time eBay asks for a signature, then saved (encrypted).
 */
async function signingKeyFor(
  conn: Connection,
  config: EbayConfig,
  fetchImpl: FetchLike,
  save: Save,
  replace = false,
): Promise<SigningKey> {
  const privateKey = decryptToken(conn.signing_private_key, config.clientSecret);
  const expires = conn.signing_key_expires_at
    ? new Date(conn.signing_key_expires_at).getTime()
    : Number.POSITIVE_INFINITY;
  if (!replace && privateKey && conn.signing_jwe && expires - Date.now() > DAY) {
    return { jwe: conn.signing_jwe, privateKey };
  }
  const app = await applicationToken(config, fetchImpl);
  const key = await createSigningKey(config, app.accessToken, fetchImpl);
  const { error } = await save({
    signing_key_id: key.id,
    signing_private_key: encryptToken(key.privateKey, config.clientSecret),
    signing_jwe: key.jwe,
    signing_key_expires_at: key.expiresAt?.toISOString() ?? null,
  });
  if (error) throw new Error(explainDataError(error).title);
  return { jwe: key.jwe, privateKey: key.privateKey };
}
