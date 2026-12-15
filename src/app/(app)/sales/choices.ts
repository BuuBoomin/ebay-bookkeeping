import "server-only";
import { unitsCost } from "@/lib/listing-costs";
import { toCents } from "@/lib/money";
import type { PageContext } from "@/lib/session";
import type { ListingOption, StockOption } from "./sale-form";

/**
 * What a sale can be linked to: an eBay listing (whose purchase cost then
 * comes across) or, for older records, a stock item.
 */
export async function saleChoices(
  ctx: PageContext,
  current?: { item_id: string | null; ebay_item_id: string | null },
): Promise<{ stock: StockOption[]; listings: ListingOption[]; error: { message: string; code?: string } | null }> {
  const [stockRes, costsRes, activeRes] = await Promise.all([
    ctx.supabase
      .from("items")
      .select("id, name, cost")
      .or(
        current?.item_id
          ? `status.in.(in_stock,listed),id.eq.${current.item_id}`
          : "status.in.(in_stock,listed)",
      )
      .order("name"),
    // Missing until the latest setup script has been run.
    ctx.supabase
      .from("ebay_listing_cost_status")
      .select("ebay_item_id, title, quantity, cost, units_sold, units_left"),
    ctx.supabase.from("ebay_listings").select("item_id, title").order("title"),
  ]);
  if (stockRes.error) return { stock: [], listings: [], error: stockRes.error };

  const costs = costsRes.error ? [] : costsRes.data;
  const active = activeRes.data ?? [];
  const activeIds = new Set(active.map((l) => l.item_id));
  const options = new Map<string, ListingOption>();
  for (const c of costs) {
    const left = c.units_left ?? 0;
    // Ended listings only matter while something is left, or when it's this sale's.
    if (!activeIds.has(c.ebay_item_id) && left <= 0 && c.ebay_item_id !== current?.ebay_item_id) continue;
    const sold = Math.min(c.units_sold ?? 0, c.quantity);
    options.set(c.ebay_item_id, {
      itemId: c.ebay_item_id,
      title: c.title || `eBay item ${c.ebay_item_id}`,
      active: activeIds.has(c.ebay_item_id),
      hasCost: true,
      unitsLeft: left,
      nextUnitCents: left > 0 ? unitsCost(toCents(c.cost), c.quantity, sold, sold + 1) : null,
    });
  }
  for (const l of active) {
    if (options.has(l.item_id)) continue;
    options.set(l.item_id, { itemId: l.item_id, title: l.title, active: true, hasCost: false, unitsLeft: 0, nextUnitCents: null });
  }
  const id = current?.ebay_item_id;
  if (id && !options.has(id)) {
    options.set(id, { itemId: id, title: `eBay item ${id}`, active: false, hasCost: false, unitsLeft: 0, nextUnitCents: null });
  }

  return {
    stock: stockRes.data,
    listings: [...options.values()].sort((a, b) => a.title.localeCompare(b.title)),
    error: null,
  };
}
