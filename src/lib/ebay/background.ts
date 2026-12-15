import { explainDataError } from "@/lib/data-errors";
import { isValidTimeZone } from "@/lib/periods";
import type { AdminClient } from "@/lib/supabase/admin";
import { syncEbay, type SyncOutcome } from "./sync";

type FetchLike = typeof fetch;

export type BackgroundResult = { status: SyncOutcome["status"] | "skipped"; added: number; updated: number };

/** How long one background run may spend; Vercel allows the route 60 seconds. */
export const BACKGROUND_BUDGET_MS = 45_000;

/**
 * Checks eBay for everyone who has it connected, oldest check first, until
 * the time runs out. The next run (10 minutes later) carries on.
 */
export async function runBackgroundSync(
  admin: AdminClient,
  { budgetMs = BACKGROUND_BUDGET_MS, fetchImpl }: { budgetMs?: number; fetchImpl?: FetchLike } = {},
): Promise<BackgroundResult[]> {
  const started = Date.now();
  const left = () => budgetMs - (Date.now() - started);

  const { data: connections, error } = await admin
    .from("ebay_connections")
    .select("user_id, time_zone")
    .eq("needs_reconnect", false)
    .order("last_synced_at", { ascending: true, nullsFirst: true });
  if (error) throw new Error(explainDataError(error).title);

  const results: BackgroundResult[] = [];
  for (const conn of connections ?? []) {
    if (left() < 5_000) break;
    // Sales are dated in your time zone, which the site learns when you use
    // it. Until then, leave it to the check that runs when you open the site.
    if (!conn.time_zone || !isValidTimeZone(conn.time_zone)) {
      results.push({ status: "skipped", added: 0, updated: 0 });
      continue;
    }
    const { data: settings } = await admin
      .from("settings")
      .select("tax_year_start_month")
      .eq("user_id", conn.user_id)
      .maybeSingle();
    const result: BackgroundResult = { status: "ok", added: 0, updated: 0 };
    // A first import comes in a chunk at a time: keep going while there's time.
    for (;;) {
      const outcome = await syncEbay(
        {
          supabase: admin,
          userId: conn.user_id,
          timeZone: conn.time_zone,
          taxYearStartMonth: settings?.tax_year_start_month ?? 1,
          background: true,
        },
        { budgetMs: Math.max(left() - 3_000, 1_000), fetchImpl },
      );
      result.status = outcome.status;
      if (outcome.status !== "ok") break;
      result.added += outcome.added;
      result.updated += outcome.updated;
      if (!outcome.more || left() < 5_000) break;
    }
    results.push(result);
  }
  return results;
}
