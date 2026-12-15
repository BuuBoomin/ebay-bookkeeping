import type { PageContext } from "@/lib/session";
import type { PurchaseOption } from "./item-form";

/** Recent purchases to pick from, plus the one already linked. */
export async function purchaseOptions(
  ctx: PageContext,
  includeId: string | null,
): Promise<PurchaseOption[]> {
  const { data } = await ctx.supabase
    .from("purchases")
    .select("id, purchased_on, source, description")
    .order("purchased_on", { ascending: false })
    .limit(200);
  const rows = data ?? [];
  if (includeId && !rows.some((r) => r.id === includeId)) {
    const { data: extra } = await ctx.supabase
      .from("purchases")
      .select("id, purchased_on, source, description")
      .eq("id", includeId)
      .maybeSingle();
    if (extra) rows.unshift(extra);
  }
  return rows.map((p) => ({
    id: p.id,
    label: `${ctx.fmt.date(p.purchased_on)} · ${p.description || p.source}`,
  }));
}
