import { ebayConfig } from "@/lib/ebay/config";
import type { PageContext } from "@/lib/session";
import { EbaySync } from "./ebay-sync";

/** The eBay sync line on the Overview and Sales pages (nothing if eBay isn't connected). */
export async function EbayStatus({ ctx }: { ctx: PageContext }) {
  if (!ebayConfig()) return null;
  const { data: conn, error } = await ctx.supabase
    .from("ebay_connections")
    .select("last_synced_at, synced_through, needs_reconnect, last_error")
    .maybeSingle();
  if (error || !conn) return null;
  return (
    <div className="mb-4">
      <EbaySync
        lastSyncedAt={conn.last_synced_at}
        importing={!conn.synced_through}
        needsReconnect={conn.needs_reconnect}
        lastError={conn.last_error}
      />
    </div>
  );
}
