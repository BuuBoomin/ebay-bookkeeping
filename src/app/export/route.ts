import type { NextRequest } from "next/server";
import { saleProfitCents } from "@/lib/calc";
import { channelLabel, statusLabel } from "@/lib/constants";
import { toCsv } from "@/lib/csv";
import { explainDataError } from "@/lib/data-errors";
import { toCents } from "@/lib/money";
import { resolvePeriod } from "@/lib/periods";
import { getContext } from "@/lib/session";

const PAGE = 1000;

/** Fetch every row, a page at a time (the API returns at most 1000 at once). */
async function fetchAll<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string | null } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new ExportError(error);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

class ExportError extends Error {
  constructor(readonly dataError: { message: string; code?: string | null }) {
    super(dataError.message);
  }
}

const amount = (value: number) => (toCents(value) / 100).toFixed(2);

const COST_FROM: Record<string, string> = {
  listing: "eBay listing",
  manual: "Typed in",
  item: "Older stock item",
};

export async function GET(request: NextRequest) {
  try {
    return await buildExport(request);
  } catch (error) {
    if (!(error instanceof ExportError)) throw error;
    const { title, body } = explainDataError(error.dataError);
    return new Response(`${title}. ${body}\n\nDetails: ${error.message}\n`, {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

async function buildExport(request: NextRequest) {
  const ctx = await getContext();
  const params = request.nextUrl.searchParams;
  const type = params.get("type") ?? "sales";
  const period = resolvePeriod(params.get("period"), ctx.today, ctx.taxYearStartMonth);

  function within<Q extends { gte(c: string, v: string): Q; lte(c: string, v: string): Q }>(
    query: Q,
    column: string,
  ): Q {
    let q = query;
    if (period.start) q = q.gte(column, period.start);
    if (period.end) q = q.lte(column, period.end);
    return q;
  }

  let csv: string;
  switch (type) {
    case "sales": {
      const rows = await fetchAll((from, to) =>
        within(ctx.supabase.from("sales").select("*"), "sold_on")
          .order("sold_on")
          .order("created_at")
          .range(from, to),
      );
      csv = toCsv(
        [
          "Date",
          "Sold on",
          "Item",
          "Sale price",
          "Postage charged",
          "Refunded",
          "Fees",
          "Postage paid",
          "Item cost",
          "Item cost from",
          "Profit",
          "eBay order",
          "eBay item",
          "Notes",
        ],
        rows.map((s) => [
          s.sold_on,
          channelLabel(s.channel),
          s.title,
          amount(s.sale_price),
          amount(s.shipping_charged),
          amount(s.refunded),
          amount(s.fees),
          amount(s.shipping_cost),
          amount(s.cost_of_goods),
          COST_FROM[s.cost_source ?? ""] ?? (toCents(s.cost_of_goods) ? "Typed in" : "Not known"),
          (saleProfitCents(s) / 100).toFixed(2),
          s.ebay_order_id,
          s.ebay_item_id,
          s.notes,
        ]),
      );
      break;
    }
    case "purchases": {
      const rows = await fetchAll((from, to) =>
        within(ctx.supabase.from("purchases").select("*, items(count)"), "purchased_on")
          .order("purchased_on")
          .order("created_at")
          .range(from, to),
      );
      csv = toCsv(
        ["Date", "Description", "Where", "Total paid", "Items", "Receipt attached", "Notes"],
        rows.map((p) => [
          p.purchased_on,
          p.description,
          p.source,
          amount(p.total_cost),
          p.items[0]?.count ?? 0,
          p.receipt_path ? "Yes" : "No",
          p.notes,
        ]),
      );
      break;
    }
    case "expenses": {
      const rows = await fetchAll((from, to) =>
        within(ctx.supabase.from("expenses").select("*"), "spent_on")
          .order("spent_on")
          .order("created_at")
          .range(from, to),
      );
      csv = toCsv(
        ["Date", "Category", "Description", "Amount", "Receipt attached", "Notes"],
        rows.map((e) => [
          e.spent_on,
          e.category,
          e.description,
          amount(e.amount),
          e.receipt_path ? "Yes" : "No",
          e.notes,
        ]),
      );
      break;
    }
    case "listings": {
      const [rows, active] = await Promise.all([
        fetchAll((from, to) =>
          ctx.supabase.from("ebay_listing_cost_status").select("*").order("created_at").range(from, to),
        ),
        fetchAll((from, to) => ctx.supabase.from("ebay_listings").select("item_id").range(from, to)),
      ]);
      const listed = new Set(active.map((l) => l.item_id));
      csv = toCsv(
        ["eBay item", "Title", "Status", "Quantity", "Sold", "Left", "Cost", "Cost of what's left", "Bought on", "Bought from", "Notes"],
        rows.map((c) => [
          c.ebay_item_id,
          c.title,
          listed.has(c.ebay_item_id) ? "Listed" : "Ended",
          c.quantity,
          c.units_sold ?? 0,
          c.units_left ?? 0,
          amount(c.cost),
          ((c.cents_left ?? 0) / 100).toFixed(2),
          c.purchased_on,
          c.purchase_source || c.purchase_description,
          c.purchase_notes,
        ]),
      );
      break;
    }
    case "stock": {
      const rows = await fetchAll((from, to) =>
        ctx.supabase
          .from("items")
          .select("*, purchases(purchased_on, source, description)")
          .order("created_at")
          .range(from, to),
      );
      csv = toCsv(
        ["Item", "Status", "Cost", "Bought on", "Bought from", "Notes"],
        rows.map((i) => [
          i.name,
          statusLabel(i.status),
          amount(i.cost),
          i.purchases?.purchased_on ?? "",
          i.purchases ? i.purchases.source || i.purchases.description : "",
          i.notes,
        ]),
      );
      break;
    }
    default:
      return new Response("Unknown export type", { status: 400 });
  }

  const suffix =
    type === "stock" || type === "listings"
      ? ctx.today
      : period.key === "all"
        ? "all-time"
        : `${period.start}-to-${period.end}`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${type}-${suffix}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
