import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { explainDataError } from "@/lib/data-errors";
import { EbayApiError, getOrdersPage } from "./api";
import { ebayConfig, type EbayConfig } from "./config";
import { decryptToken, encryptToken } from "./crypto";
import { EbayAuthError, refreshAccessToken } from "./oauth";
import { orderToSales, type ImportRow } from "./orders";

type FetchLike = typeof fetch;
type Connection = Database["public"]["Tables"]["ebay_connections"]["Row"];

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
      /** The first import isn't finished yet: call again. */
      more: boolean;
      lastSyncedAt: string;
    };

export type SyncContext = {
  supabase: SupabaseClient<Database>;
  userId: string;
  timeZone: string;
  taxYearStartMonth: number;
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

  const save = (values: Database["public"]["Tables"]["ebay_connections"]["Update"]) =>
    supabase.from("ebay_connections").update(values).eq("user_id", userId);

  try {
    let token = await accessTokenFor(conn, config, fetchImpl, save);
    let refreshed = false;
    // If eBay turns down a token that should still be good, get a new one once.
    const ordersPage = async (filter: string, offset: number) => {
      try {
        return await getOrdersPage(config, token, filter, offset, fetchImpl);
      } catch (err) {
        if (!(err instanceof EbayApiError && err.status === 401) || refreshed) throw err;
        refreshed = true;
        token = await accessTokenFor(conn, config, fetchImpl, save, true);
        return getOrdersPage(config, token, filter, offset, fetchImpl);
      }
    };
    let added = 0;
    let updated = 0;
    let currency = conn.currency;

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
          const { data, error } = await supabase.rpc("ebay_import_sales", { p_sales: rows });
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

    if (!syncedThrough) {
      // First import: orders created since the start of last tax year, a month at a time.
      const from = conn.backfill_from
        ? new Date(conn.backfill_from)
        : firstImportFrom(now, ctx.timeZone, ctx.taxYearStartMonth);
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

    const lastSyncedAt = iso(now);
    await save({
      synced_through: syncedThrough ? iso(syncedThrough) : null,
      last_synced_at: lastSyncedAt,
      last_error: null,
      currency,
      sync_started_at: null,
    });
    return { status: "ok", added, updated, more, lastSyncedAt };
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
  save: (values: Database["public"]["Tables"]["ebay_connections"]["Update"]) => PromiseLike<unknown>,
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
  const tokens = await refreshAccessToken(config, refreshToken, fetchImpl);
  await save({
    access_token: encryptToken(tokens.accessToken, config.clientSecret),
    access_token_expires_at: tokens.accessTokenExpiresAt.toISOString(),
  });
  return tokens.accessToken;
}
