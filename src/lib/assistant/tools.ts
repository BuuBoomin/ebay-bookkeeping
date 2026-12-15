// The only lookups Ask Resale Ledger can run. Each one reads your records
// through your own signed-in session, so the database's row rules keep every
// account to its own data. None of them write anything.

import { saleIncomeCents, saleProfitCents, summarize } from "@/lib/calc";
import { checkBarcode, nearMiss, normalizeName, notTheItem, sameName } from "@/lib/calculator/match";
import { formatRoi } from "@/lib/calculator/deal";
import { explainDataError, type DataError } from "@/lib/data-errors";
import { isPeriodKey, resolvePeriod } from "@/lib/periods";
import type { PageContext } from "@/lib/session";
import type { Answer, ExactSalesResult, SaleEvidence } from "./answers";
import { LEDGER_OPS, type LedgerQuery } from "./intents";

const MAX_NAME = 200;
const ROW_CAP = 1000;

/** Checks a request from the browser is one of the allowed lookups with sensible values. */
export function validateQuery(input: unknown): LedgerQuery | null {
  if (!input || typeof input !== "object") return null;
  const q = input as Record<string, unknown>;
  if (!(LEDGER_OPS as readonly unknown[]).includes(q.op)) return null;
  switch (q.op) {
    case "findMyExactSales": {
      const name = typeof q.name === "string" ? q.name.trim().slice(0, MAX_NAME) : "";
      const barcode = typeof q.barcode === "string" ? q.barcode.trim().slice(0, 20) : "";
      if (!name && !barcode) return null;
      return { op: "findMyExactSales", name, ...(barcode ? { barcode } : {}) };
    }
    case "getProfitReport":
    case "rankCompletedSales":
      return isPeriodKey(q.period) ? { op: q.op, period: q.period } : null;
    case "getAgedListings":
      return Number.isInteger(q.days) && (q.days as number) >= 1 && (q.days as number) <= 3650
        ? { op: "getAgedListings", days: q.days as number }
        : null;
    case "getUnsoldCost":
      return { op: "getUnsoldCost" };
  }
  return null;
}

function failed(error: DataError): Answer {
  const e = explainDataError(error);
  return { label: "My business", text: `${e.title}. ${e.body}` };
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function findMyExactSales(
  ctx: PageContext,
  q: Extract<LedgerQuery, { op: "findMyExactSales" }>,
): Promise<ExactSalesResult> {
  if (q.barcode) {
    const check = checkBarcode(q.barcode);
    if (!check.ok) return { status: "unavailable", message: check.reason };
    // Never swap a barcode search for a name search without saying so.
    return {
      status: "unavailable",
      message:
        "Your recorded sales don't store barcodes, so they can't be searched by barcode. Clear the barcode to search by the exact name instead.",
    };
  }
  const wanted = normalizeName(q.name);
  // Search with the longest word to narrow it down, then compare names exactly here.
  const word = wanted.split(" ").sort((a, b) => b.length - a.length)[0] ?? "";
  const { data, error } = await ctx.supabase
    .from("sales")
    .select("id, title, sold_on, sale_price, shipping_charged, refunded, ebay_line_item_id")
    .ilike("title", `%${escapeLike(word)}%`)
    .order("sold_on", { ascending: false })
    .limit(ROW_CAP);
  if (error) return { status: "unavailable", message: failed(error).text };

  const sales: SaleEvidence[] = [];
  const excluded: { title: string; reason: string; href: string }[] = [];
  const nearMisses: { title: string; reason: string; words: string; href: string }[] = [];
  const seen = new Set<string>();
  for (const s of data) {
    const href = `/sales/${s.id}`;
    if (!sameName(q.name, s.title)) {
      const miss = nearMiss(q.name, s.title);
      if (miss.status === "excluded" && nearMisses.length < 20) nearMisses.push({ title: s.title, href, reason: miss.reason, words: miss.words });
      continue;
    }
    const total = saleIncomeCents({ ...s, fees: 0, shipping_cost: 0, cost_of_goods: 0 });
    const key = s.ebay_line_item_id ?? `${s.sold_on}|${total}`;
    if (s.refunded > 0) excluded.push({ title: s.title, href, reason: "Refunded or cancelled" });
    else if (total <= 0) excluded.push({ title: s.title, href, reason: "No sold amount" });
    else if (seen.has(key)) excluded.push({ title: s.title, href, reason: "Looks like a duplicate: same date and amount" });
    else if (notTheItem(s.title) && !notTheItem(q.name)) excluded.push({ title: s.title, href, reason: notTheItem(s.title)!.reason });
    else {
      seen.add(key);
      sales.push({ id: s.id, title: s.title, soldOn: s.sold_on, totalCents: total, href });
    }
  }
  return { status: "ok", currency: ctx.currency, sales, excluded, nearMisses };
}

async function profitReport(ctx: PageContext, key: LedgerQuery & { op: "getProfitReport" }): Promise<Answer> {
  const period = resolvePeriod(key.period, ctx.today, ctx.taxYearStartMonth);
  const { data, error } = await ctx.supabase
    .rpc("period_summary", {
      ...(period.start ? { p_start: period.start } : {}),
      ...(period.end ? { p_end: period.end } : {}),
    })
    .single();
  if (error) return failed(error);
  const s = summarize(data);
  const m = ctx.fmt.money;
  return {
    label: "My business",
    period: period.label,
    text: `Your profit for ${period.label} is ${m(s.cashProfit)} (${ctx.currency}). On the items you sold, you made ${m(s.itemProfit)}.`,
    calculation: [
      `Sales ${m(s.income)} from ${s.salesCount} ${s.salesCount === 1 ? "sale" : "sales"}, after refunds`,
      `− fees and postage ${m(s.sellingCosts)}`,
      `− purchases ${m(s.purchases)}`,
      `− expenses ${m(s.expenses)}`,
      `= profit ${m(s.cashProfit)}`,
      `Profit on items sold uses what each sold item cost (${m(s.costOfGoods)}) instead of purchases.`,
      "The same figures as Overview for this period.",
    ],
    links: [
      { href: `/?period=${period.key}`, label: "Open Overview" },
      { href: `/sales?period=${period.key}`, label: "View sales" },
    ],
  };
}

async function agedListings(ctx: PageContext, q: LedgerQuery & { op: "getAgedListings" }): Promise<Answer> {
  const cutoff = new Date(Date.now() - q.days * 86_400_000).toISOString();
  const { data, error, count } = await ctx.supabase
    .from("ebay_listings")
    .select("item_id, title, price, currency, started_at, url", { count: "exact" })
    .lt("started_at", cutoff)
    .order("started_at", { ascending: true })
    .limit(50);
  if (error) return failed(error);
  const n = count ?? data.length;
  const { data: costs } = data.length
    ? await ctx.supabase
        .from("ebay_listing_cost_status")
        .select("ebay_item_id, cents_left")
        .in("ebay_item_id", data.map((l) => l.item_id))
    : { data: [] };
  const costOf = new Map((costs ?? []).map((c) => [c.ebay_item_id, c.cents_left ?? 0]));
  return {
    label: "My business",
    period: `Listed before ${ctx.fmt.date(cutoff.slice(0, 10))}`,
    text: n
      ? `${n} active ${n === 1 ? "listing has" : "listings have"} been up for over ${q.days} days.`
      : `None of your active listings have been up for over ${q.days} days.`,
    records: data.map((l) => ({
      title: l.title,
      meta: [
        l.started_at ? `Listed ${ctx.fmt.date(l.started_at.slice(0, 10))}` : null,
        costOf.has(l.item_id) ? `cost ${ctx.fmt.money(costOf.get(l.item_id)!)}` : "no cost yet",
      ]
        .filter(Boolean)
        .join(" · "),
      amount: l.price === null ? undefined : `${l.currency ?? ""} ${Number(l.price).toFixed(2)}`.trim(),
      href: l.url ?? undefined,
    })),
    calculation: [
      `Active listings copied from eBay that started more than ${q.days} days ago.`,
      "Cost is what you added to the listing on Listings, for the units not sold yet.",
      ...(n > data.length ? [`Showing the oldest ${data.length}.`] : []),
    ],
    links: [{ href: "/listings?sort=oldest", label: "Open Listings" }],
  };
}

async function unsoldCost(ctx: PageContext): Promise<Answer> {
  const [summary, costs, listings, oldTop] = await Promise.all([
    ctx.supabase.rpc("period_summary", {}).single(),
    ctx.supabase
      .from("ebay_listing_cost_status")
      .select("ebay_item_id, title, quantity, units_left, cents_left")
      .gt("units_left", 0),
    ctx.supabase.from("ebay_listings").select("item_id"),
    ctx.supabase
      .from("items")
      .select("id, name, cost, status")
      .in("status", ["in_stock", "listed"])
      .order("cost", { ascending: false })
      .limit(10),
  ]);
  const error = summary.error ?? listings.error ?? oldTop.error;
  if (error) return failed(error);
  const s = summarize(summary.data!);
  // Without the latest setup script there are no listing costs yet.
  const withCost = costs.error ? [] : costs.data;
  const active = new Set(listings.data!.map((l) => l.item_id));
  const costed = new Set(withCost.map((c) => c.ebay_item_id));
  const missing = [...active].filter((id) => !costed.has(id)).length;
  const listingCents = withCost.reduce((sum, c) => sum + (c.cents_left ?? 0), 0);
  const units = withCost.reduce((sum, c) => sum + (c.units_left ?? 0), 0);
  const total = listingCents + s.stockCost;

  const records = [
    ...withCost.map((c) => ({
      title: c.title || `eBay item ${c.ebay_item_id}`,
      meta: `${active.has(c.ebay_item_id) ? "Listed" : "Listing ended"}${(c.units_left ?? 0) > 1 ? ` · ${c.units_left} left` : ""}`,
      cents: c.cents_left ?? 0,
      href: active.has(c.ebay_item_id) ? `/listings?q=${encodeURIComponent(c.title.slice(0, 60))}` : "/listings#ended-heading",
    })),
    ...oldTop.data!.map((i) => ({
      title: i.name,
      meta: "Older stock item",
      cents: Math.round(Number(i.cost) * 100),
      href: "/purchases",
    })),
  ]
    .sort((a, b) => b.cents - a.cents)
    .slice(0, 10);

  return {
    label: "My business",
    period: "Right now",
    text:
      `You have ${ctx.fmt.money(total)} (${ctx.currency}) of known purchase cost in things not sold yet` +
      (missing ? `, plus ${missing} eBay ${missing === 1 ? "listing" : "listings"} with no purchase cost recorded.` : "."),
    records: records.map((r) => ({ title: r.title, meta: r.meta, amount: ctx.fmt.money(r.cents), href: r.href })),
    calculation: [
      `What's left of the cost you added to eBay listings: ${ctx.fmt.money(listingCents)} for ${units} ${units === 1 ? "unit" : "units"}, including listings that ended without selling.`,
      ...(s.stockCount ? [`Older stock items from before Listings, not sold yet: ${ctx.fmt.money(s.stockCost)}.`] : []),
      ...(missing
        ? [`${missing} active ${missing === 1 ? "listing has" : "listings have"} no purchase cost yet, so ${missing === 1 ? "it isn't" : "they aren't"} counted. An unknown cost is never treated as zero.`]
        : []),
      "Purchases not assigned to any listing aren't counted.",
    ],
    links: [
      missing ? { href: "/listings?show=missing", label: "Add missing costs" } : { href: "/listings", label: "Open Listings" },
    ],
  };
}

async function rankSales(ctx: PageContext, q: LedgerQuery & { op: "rankCompletedSales" }): Promise<Answer> {
  const period = resolvePeriod(q.period, ctx.today, ctx.taxYearStartMonth);
  let query = ctx.supabase
    .from("sales")
    .select("id, title, sold_on, sale_price, shipping_charged, refunded, fees, shipping_cost, cost_of_goods")
    .order("sold_on", { ascending: false })
    .limit(ROW_CAP);
  if (period.start) query = query.gte("sold_on", period.start);
  if (period.end) query = query.lte("sold_on", period.end);
  const { data, error } = await query;
  if (error) return failed(error);
  if (!data.length) return { label: "My business", period: period.label, text: `No sales recorded for ${period.label}.` };

  const m = ctx.fmt.money;
  const rows = data.map((s) => ({ s, profit: saleProfitCents(s), cost: Math.round(s.cost_of_goods * 100) }));
  const byProfit = [...rows].sort((a, b) => b.profit - a.profit).slice(0, 5);
  const withCost = rows.filter((r) => r.cost > 0);
  const byRoi = withCost
    .map((r) => ({ ...r, roiBps: Math.round((r.profit * 10_000) / r.cost) }))
    .sort((a, b) => b.roiBps - a.roiBps)
    .slice(0, 5);
  const best = byProfit[0];
  return {
    label: "My business",
    period: period.label,
    text: `Your most profitable sale in ${period.label} was “${best.s.title}”, making ${m(best.profit)} (${ctx.currency}).`,
    records: byProfit.map((r) => ({
      title: r.s.title,
      meta: ctx.fmt.date(r.s.sold_on),
      amount: m(r.profit),
      href: `/sales/${r.s.id}`,
    })),
    setAside: byRoi.map((r) => ({
      title: r.s.title,
      meta: `Return ${formatRoi(r.roiBps)} on ${m(r.cost)} cost`,
      amount: m(r.profit),
      href: `/sales/${r.s.id}`,
    })),
    calculation: [
      "Profit per sale = sale price + postage charged − refunds − fees − postage paid − item cost.",
      "Best return ranks profit ÷ item cost, only for sales with a cost recorded.",
      `${rows.length - withCost.length} of ${rows.length} sales have no item cost recorded, so their profit may be overstated and they're left out of the return ranking.`,
      ...(data.length === ROW_CAP ? [`Only the latest ${ROW_CAP} sales were checked.`] : []),
    ],
  };
}

export async function runLedgerQuery(ctx: PageContext, q: LedgerQuery): Promise<Answer> {
  switch (q.op) {
    case "getProfitReport":
      return profitReport(ctx, q);
    case "getAgedListings":
      return agedListings(ctx, q);
    case "getUnsoldCost":
      return unsoldCost(ctx);
    case "rankCompletedSales":
      return rankSales(ctx, q);
    case "findMyExactSales": {
      const r = await findMyExactSales(ctx, q);
      if (r.status === "unavailable") return { label: "My sales", text: r.message };
      const n = r.sales.length;
      const m = ctx.fmt.money;
      return {
        label: "My sales",
        period: "All time",
        text: n
          ? `Yes, you've sold “${q.name}” ${n} ${n === 1 ? "time" : "times"}.`
          : `No sales with exactly the name “${q.name}”.`,
        records: r.sales.map((s) => ({ title: s.title, meta: ctx.fmt.date(s.soldOn), amount: m(s.totalCents), href: s.href })),
        setAside: [
          ...r.excluded.map((e) => ({ title: e.title, meta: `Not counted: ${e.reason}`, href: e.href })),
          ...r.nearMisses.map((e) => ({ title: e.title, meta: `Not the same: ${e.reason}${e.words ? ` (“${e.words}”)` : ""}`, href: e.href })),
        ],
        calculation: [
          "Only sales with exactly the same name count (letter case and spacing ignored).",
          "Amounts are what the buyer paid: sale price plus postage, before tax.",
        ],
      };
    }
  }
}
