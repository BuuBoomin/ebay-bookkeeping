import { ExternalLink, ImageOff, Search } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { DataErrorNotice } from "@/components/data-error-notice";
import { EbaySync } from "@/components/ebay-sync";
import { Badge, EmptyState, LoadingList, PageHeader } from "@/components/ui";
import { ebayConfig, hasListingsAccess } from "@/lib/ebay/config";
import { explainDataError } from "@/lib/data-errors";
import {
  AGE_BANDS,
  daysBetween,
  defaultsFrom,
  estimateListing,
  type Defaults,
  type ListingEstimate,
} from "@/lib/listing-costs";
import { formatMoney, isCurrency, toCents } from "@/lib/money";
import { todayIn } from "@/lib/periods";
import { getContext, type PageContext } from "@/lib/session";
import type { Database } from "@/database.types";
import { CostButton, CostSheetProvider, MoveCost, NextMissingButton, type SheetListing } from "./cost-sheet";

export const metadata: Metadata = { title: "Listings" };

const SORTS = [
  { key: "newest", label: "Newest" },
  { key: "oldest", label: "Longest listed" },
  { key: "profit", label: "Highest profit" },
  { key: "profit-low", label: "Lowest profit" },
  { key: "roi", label: "Highest ROI" },
  { key: "roi-low", label: "Lowest ROI" },
  { key: "cost", label: "Highest cost" },
  { key: "watched", label: "Most watched" },
  { key: "price", label: "Highest price" },
] as const;
type SortKey = (typeof SORTS)[number]["key"];

const FILTERS = [
  { key: "all", label: "All" },
  { key: "missing", label: "Missing cost" },
  { key: "costed", label: "Cost recorded" },
  { key: "loss", label: "Potential loss" },
  { key: "multi", label: "More than one" },
  { key: "old", label: "Older (60+ days)" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

type CostRow = Database["public"]["Views"]["ebay_listing_cost_status"]["Row"];

type Listing = {
  item_id: string;
  title: string;
  price: number | null;
  currency: string | null;
  quantity_available: number | null;
  quantity_sold: number | null;
  watchers: number | null;
  bids: number | null;
  listing_type: string | null;
  started_at: string | null;
  ends_at: string | null;
  url: string | null;
  image_url: string | null;
};

export default function ListingsPage({ searchParams }: PageProps<"/listings">) {
  return (
    <Suspense fallback={<LoadingList />}>
      <Listings searchParams={searchParams} />
    </Suspense>
  );
}

async function Listings({ searchParams }: Pick<PageProps<"/listings">, "searchParams">) {
  const ctx = await getContext();
  const params = await searchParams;
  const sort = SORTS.find((s) => s.key === params.sort) ?? SORTS[0];
  const filter = FILTERS.find((f) => f.key === params.show) ?? FILTERS[0];
  const age = AGE_BANDS.find((b) => b.key === params.age) ?? null;
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const header = (subtitle: string) => <PageHeader title="Listings" subtitle={subtitle} />;

  if (!ebayConfig()) {
    return (
      <>
        {header("What you have for sale on eBay")}
        <EmptyState
          title="eBay isn’t set up yet"
          body="Once the site has your eBay keys and you connect your eBay account, your active listings show up here."
          action={
            <Link href="/settings/ebay" className="btn btn-primary">
              Set up eBay
            </Link>
          }
        />
      </>
    );
  }

  const { data: conn, error: connError } = await ctx.supabase
    .from("ebay_connections")
    .select(
      "last_synced_at, synced_through, needs_reconnect, last_error, scopes, listings_synced_at, listings_error, marketplace_id",
    )
    .maybeSingle();
  if (connError) return <DataErrorNotice error={connError} />;

  if (!conn) {
    return (
      <>
        {header("What you have for sale on eBay")}
        <EmptyState
          title="Connect eBay to see your listings"
          body="Your active eBay listings show up here, with their prices and how many people are watching."
          action={
            <Link href="/settings#ebay" className="btn btn-primary">
              Connect eBay
            </Link>
          }
        />
      </>
    );
  }

  if (!hasListingsAccess(conn.scopes)) {
    return (
      <>
        {header("What you have for sale on eBay")}
        <EmptyState
          title="Reconnect eBay to see your listings"
          body="Tap the button and agree on eBay’s page: it asks to see your listings too, which the site only reads."
          action={
            <a href="/marketplace/connect" className="btn btn-primary">
              Reconnect eBay
            </a>
          }
        />
      </>
    );
  }

  let query = ctx.supabase
    .from("ebay_listings")
    .select(
      "item_id, title, price, currency, quantity_available, quantity_sold, watchers, bids, listing_type, started_at, ends_at, url, image_url",
    )
    .order("started_at", { ascending: false, nullsFirst: false })
    .order("item_id")
    .limit(5000);
  if (search) query = query.ilike("title", `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const since = new Date(Date.parse(`${ctx.today}T00:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: listings, error }, costsRes, recentRes] = await Promise.all([
    query,
    ctx.supabase.from("ebay_listing_cost_status").select("*").limit(10000),
    ctx.supabase
      .from("sales")
      .select("sale_price, shipping_charged, fees, shipping_cost, refunded")
      .eq("channel", "ebay")
      .not("ebay_line_item_id", "is", null)
      .gte("sold_on", since)
      .limit(2000),
  ]);
  if (error) return <DataErrorNotice error={error} />;
  // An older database without listing costs still shows listings.
  const costsMissing = costsRes.error ? explainDataError(costsRes.error) : null;
  const costs = new Map((costsRes.data ?? []).map((c) => [c.ebay_item_id!, c]));
  const defaults = defaultsFromSales(recentRes.data ?? [], conn.marketplace_id);
  const now = Date.parse(`${ctx.today}T12:00:00Z`);

  const rows = listings.map((l) => {
    const cost = costs.get(l.item_id) ?? null;
    const sameCurrency = !l.currency || l.currency === ctx.currency;
    const est = estimateListing(
      l.price === null ? null : toCents(l.price),
      l.quantity_available ?? 1,
      cost ? toStatus(cost) : null,
      defaults,
    );
    const firstListed = earliest(l.started_at, cost?.listed_at ?? null);
    return {
      listing: l,
      cost,
      est,
      sameCurrency,
      days: l.started_at ? daysBetween(l.started_at, now) : null,
      firstDays: firstListed && firstListed !== l.started_at ? daysBetween(firstListed, now) : null,
    };
  });
  type Row = (typeof rows)[number];

  const visible = rows
    .filter((r) => matchesFilter(r, filter.key))
    .filter((r) => !age || (r.days !== null && r.days >= age.min && r.days <= age.max))
    .sort(sorter(sort.key));
  const missingOrder = [
    ...visible.filter((r) => !r.cost).map((r) => r.listing.item_id),
    ...rows.filter((r) => !r.cost && !visible.includes(r)).map((r) => r.listing.item_id),
  ];

  // Ended listings that still have units with a cost: relisted or kept.
  const activeIds = new Set(listings.map((l) => l.item_id));
  const ended = search
    ? []
    : [...costs.values()].filter((c) => !activeIds.has(c.ebay_item_id!) && (c.units_left ?? 0) > 0);
  const relistTargets = rows.filter((r) => !r.cost).map((r) => ({ itemId: r.listing.item_id, title: r.listing.title }));

  const sheetListings: SheetListing[] = rows.map((r) => ({
    itemId: r.listing.item_id,
    title: r.listing.title,
    priceCents: r.listing.price === null ? null : toCents(r.listing.price),
    available: r.listing.quantity_available ?? 1,
    sold: r.listing.quantity_sold ?? 0,
    cost: r.cost ? toSheetCost(r.cost, r.listing.item_id) : null,
  }));

  const qsFor = (over: Record<string, string | null>) => {
    const qs = new URLSearchParams();
    const all = { sort: sort.key === SORTS[0].key ? null : sort.key, show: filter.key === "all" ? null : filter.key, age: age?.key ?? null, q: search || null, ...over };
    for (const [k, v] of Object.entries(all)) if (v) qs.set(k, v);
    return qs.size ? `/listings?${qs}` : "/listings";
  };

  return (
    <CostSheetProvider
      listings={sheetListings}
      missingOrder={missingOrder}
      userId={ctx.userId}
      currency={ctx.currency}
      today={ctx.today}
      defaultsNote={defaultsNote(defaults, ctx)}
    >
      {header(search ? `Matching “${search}”` : "What you have for sale on eBay")}
      <div className="mb-4">
        <EbaySync
          lastSyncedAt={conn.last_synced_at}
          importing={!conn.synced_through}
          needsReconnect={conn.needs_reconnect}
          lastError={conn.last_error}
          pageCheckedAt={conn.listings_synced_at}
        />
      </div>
      {conn.listings_error ? (
        <p className="mb-4 rounded-xl border border-line bg-warning-soft px-3 py-2 text-sm text-warning-fg">
          Couldn&rsquo;t get your listings: {conn.listings_error}
          {/eBay hasn.t let the site/.test(conn.listings_error) ? (
            <>
              {" "}
              <a href="/marketplace/connect" className="font-medium underline">
                Reconnect eBay
              </a>
            </>
          ) : null}
        </p>
      ) : null}
      {costsMissing ? (
        <p className="mb-4 rounded-xl border border-line bg-warning-soft px-3 py-2 text-sm text-warning-fg">
          {costsMissing.kind === "missing"
            ? "To add what you paid for each listing, run the latest setup script in Supabase (Settings → Database setup)."
            : costsMissing.title}
        </p>
      ) : null}

      {rows.length ? <Dashboard rows={rows} ctx={ctx} missingOrder={missingOrder} defaults={defaults} /> : null}

      <form action="/listings" className="relative mb-3" role="search">
        {sort.key !== SORTS[0].key ? <input type="hidden" name="sort" value={sort.key} /> : null}
        {filter.key !== "all" ? <input type="hidden" name="show" value={filter.key} /> : null}
        {age ? <input type="hidden" name="age" value={age.key} /> : null}
        <Search
          size={17}
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
        />
        <input
          type="search"
          name="q"
          defaultValue={search}
          placeholder="Search your listings"
          aria-label="Search your listings"
          className="input pl-9"
          enterKeyHint="search"
        />
      </form>
      <ChipRow label="Show">
        {FILTERS.map((f) => (
          <Chip key={f.key} href={qsFor({ show: f.key === "all" ? null : f.key })} current={f.key === filter.key}>
            {f.label}
          </Chip>
        ))}
      </ChipRow>
      <ChipRow label="Time listed">
        <Chip href={qsFor({ age: null })} current={!age}>
          Any age
        </Chip>
        {AGE_BANDS.map((b) => (
          <Chip key={b.key} href={qsFor({ age: b.key })} current={age?.key === b.key}>
            {b.label}
          </Chip>
        ))}
      </ChipRow>
      <ChipRow label="Sort">
        {SORTS.map((s) => (
          <Chip key={s.key} href={qsFor({ sort: s.key === SORTS[0].key ? null : s.key })} current={s.key === sort.key}>
            {s.label}
          </Chip>
        ))}
      </ChipRow>

      {visible.length === 0 ? (
        search || filter.key !== "all" || age ? (
          <EmptyState
            title={search ? `No listings match “${search}”` : "No listings match these choices"}
            action={
              <Link href="/listings" className="btn btn-secondary">
                Show all listings
              </Link>
            }
          />
        ) : !conn.listings_synced_at ? (
          <EmptyState title="Getting your listings from eBay…" body="They’ll show up here in a moment." />
        ) : (
          <EmptyState
            title="No active listings on eBay"
            body="When you list something on eBay, it shows up here within a few minutes."
          />
        )
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {visible.map((r: Row) => (
            <ListingRow key={r.listing.item_id} row={r} ctx={ctx} costsReady={!costsMissing} />
          ))}
        </ul>
      )}

      {ended.length ? (
        <section className="mt-6" aria-labelledby="ended-heading">
          <h2 id="ended-heading" className="mb-1 font-semibold">
            Ended with stock left
          </h2>
          <p className="mb-2 text-[13px] text-muted">
            These listings ended without selling everything. Their purchase cost is kept. If you relist one,
            move its cost to the new listing so no second purchase is needed.
          </p>
          <ul className="card divide-y divide-line">
            {ended.map((c) => (
              <li key={c.ebay_item_id} className="px-4 py-3">
                <p className="font-medium leading-snug">{c.title || `eBay item ${c.ebay_item_id}`}</p>
                <p className="text-[13px] text-muted">
                  {c.units_left} left · {ctx.fmt.money(c.cents_left ?? 0)} cost
                  {c.purchased_on ? ` · bought ${ctx.fmt.date(c.purchased_on)}` : ""}
                </p>
                <MoveCost fromItemId={c.ebay_item_id!} targets={relistTargets} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </CostSheetProvider>
  );
}

type ListingRowData = {
  listing: Listing;
  cost: CostRow | null;
  est: ListingEstimate;
  sameCurrency: boolean;
  days: number | null;
  firstDays: number | null;
};

function toStatus(c: CostRow) {
  return {
    quantity: c.quantity ?? 1,
    cents: toCents(c.cost),
    unitsSold: c.units_sold ?? 0,
    est_fees: c.est_fees,
    est_postage: c.est_postage,
    est_buyer_postage: c.est_buyer_postage,
    est_packaging: c.est_packaging,
    est_ads: c.est_ads,
  };
}

function toSheetCost(c: CostRow, itemId: string): SheetListing["cost"] {
  return {
    quantity: c.quantity ?? 1,
    cents: toCents(c.cost),
    unitsSold: c.units_sold ?? 0,
    purchaseId: c.purchase_id!,
    own: c.purchase_from_item === itemId,
    purchasedOn: c.purchased_on ?? "",
    source: c.purchase_source ?? "",
    description: c.purchase_description ?? "",
    notes: c.purchase_notes ?? "",
    receiptPath: c.purchase_receipt_path,
    purchaseTotalCents: toCents(c.purchase_total),
    est_fees: c.est_fees,
    est_postage: c.est_postage,
    est_buyer_postage: c.est_buyer_postage,
    est_packaging: c.est_packaging,
    est_ads: c.est_ads,
    manualSales: c.manual_cost_sales ?? 0,
  };
}

function earliest(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(b) < Date.parse(a) ? b : a;
}

/** Typical fees and postage from the last 90 days of eBay sales (refunded ones left out). */
function defaultsFromSales(
  sales: { sale_price: number; shipping_charged: number; fees: number; shipping_cost: number; refunded: number }[],
  marketplaceId: string | null,
): Defaults {
  const kept = sales.filter((s) => !(s.refunded > 0));
  const withPostage = kept.filter((s) => s.shipping_cost > 0);
  return defaultsFrom({
    count: kept.length,
    income: kept.reduce((n, s) => n + toCents(s.sale_price) + toCents(s.shipping_charged), 0),
    fees: kept.reduce((n, s) => n + toCents(s.fees), 0),
    postage: withPostage.reduce((n, s) => n + toCents(s.shipping_cost), 0),
    withPostage: withPostage.length,
    postageCharged: kept.reduce((n, s) => n + toCents(s.shipping_charged), 0),
  }, marketplaceId);
}

function defaultsNote(d: Defaults, ctx: PageContext): string {
  const rate = `${(d.rateBps / 100).toFixed(1)}%`;
  if (d.basis.kind === "your-sales") {
    return `Estimates use your last ${d.basis.sales} eBay sales: fees of about ${rate} of what the buyer pays${
      d.postageCents !== null ? `, ${ctx.fmt.money(d.postageCents)} postage paid` : ""
    } and ${ctx.fmt.money(d.buyerPostageCents)} postage charged per sale.`;
  }
  const small =
    d.smallOrderMaxCents !== undefined && d.smallOrderFixedCents !== undefined
      ? ` (${ctx.fmt.money(d.smallOrderFixedCents)} on orders of ${ctx.fmt.money(d.smallOrderMaxCents)} or less)`
      : "";
  return `Estimates use ${d.basis.site}'s standard fee of ${rate} of what the buyer pays plus ${ctx.fmt.money(d.fixedCents)} an order${small}, for most categories with no shop subscription. Postage isn't counted until you add it.`;
}

function matchesFilter(r: ListingRowData, key: FilterKey): boolean {
  switch (key) {
    case "missing":
      return !r.cost;
    case "costed":
      return Boolean(r.cost);
    case "loss":
      return r.est.profit !== null && r.est.profit < 0;
    case "multi":
      return (r.listing.quantity_available ?? 1) > 1;
    case "old":
      return r.days !== null && r.days >= 60;
    default:
      return true;
  }
}

function sorter(key: SortKey) {
  // Listings without the figure go last, whichever way it's sorted.
  const by = (get: (r: ListingRowData) => number | null, desc: boolean) => (a: ListingRowData, b: ListingRowData) => {
    const x = get(a);
    const y = get(b);
    if (x === null || y === null) return x === null ? (y === null ? 0 : 1) : -1;
    return desc ? y - x : x - y;
  };
  const started = (r: ListingRowData) => (r.listing.started_at ? Date.parse(r.listing.started_at) : null);
  switch (key) {
    case "oldest":
      return by(started, false);
    case "profit":
      return by((r) => r.est.profit, true);
    case "profit-low":
      return by((r) => r.est.profit, false);
    case "roi":
      return by((r) => r.est.roiBps, true);
    case "roi-low":
      return by((r) => r.est.roiBps, false);
    case "cost":
      return by((r) => r.est.unitCost, true);
    case "watched":
      return by((r) => r.listing.watchers ?? 0, true);
    case "price":
      return by((r) => (r.listing.price === null ? null : toCents(r.listing.price)), true);
    default:
      return by(started, true);
  }
}

function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 last-of-type:mb-4" role="group" aria-label={label}>
      {children}
    </div>
  );
}

function Chip({ href, current, children }: { href: string; current: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className="chip" aria-current={current ? "true" : undefined} replace scroll={false}>
      {children}
    </Link>
  );
}

/** The business at a glance. Unknown costs are never counted as zero. */
function Dashboard({
  rows,
  ctx,
  missingOrder,
  defaults,
}: {
  rows: ListingRowData[];
  ctx: PageContext;
  missingOrder: string[];
  defaults: Defaults;
}) {
  const money = ctx.fmt.money;
  const local = rows.filter((r) => r.sameCurrency);
  const units = rows.reduce((n, r) => n + Math.max(r.listing.quantity_available ?? 1, 0), 0);
  const asking = local.reduce(
    (n, r) => n + (r.listing.price === null ? 0 : toCents(r.listing.price) * Math.max(r.listing.quantity_available ?? 1, 0)),
    0,
  );
  const complete = local.filter((r) => r.est.stockCost !== null);
  const stockCost = complete.reduce((n, r) => n + (r.est.stockCost ?? 0), 0);
  const potential = complete.reduce((n, r) => n + (r.est.potentialProfit ?? 0), 0);
  const missing = rows.filter((r) => !r.cost).length;
  const partial = rows.filter((r) => r.cost && r.est.stockCost === null).length;
  const aged = rows.filter((r) => r.days !== null);
  const avgDays = aged.length ? Math.round(aged.reduce((n, r) => n + (r.days ?? 0), 0) / aged.length) : null;
  const other = rows.length - local.length;

  return (
    <section className="card mb-4 p-4" aria-label="Listings summary">
      <div className="grid grid-cols-2 gap-x-3 gap-y-3">
        <Stat label="Active listings" value={`${rows.length}`} hint={`${units} ${units === 1 ? "unit" : "units"} for sale`} />
        <Stat label="Asking value" value={money(asking)} hint={other ? `${other} in other currencies not added` : "At today's prices"} />
        <Stat
          label="Known stock cost"
          value={money(stockCost)}
          hint={`${complete.length} of ${rows.length} listings`}
        />
        <Stat
          label="Potential profit"
          value={money(potential)}
          tone={potential < 0 ? "negative" : undefined}
          hint={`Estimate, ${complete.length} of ${rows.length} listings`}
        />
        <Stat label="Missing costs" value={`${missing}`} hint={partial ? `${partial} more only partly costed` : "Listings without a cost"} />
        <Stat label="Average age" value={avgDays === null ? "—" : `${avgDays} days`} hint="Since listed on eBay" />
      </div>
      {missing || partial ? (
        <p className="mt-3 text-[13px] text-muted">
          Cost and profit only add up listings with a purchase cost; the rest aren&rsquo;t counted as free.
        </p>
      ) : null}
      <p className="mt-1 text-[13px] text-muted">
        Profit here is an estimate at the asking price
        {defaults.basis.kind === "your-sales" ? " using your recent fees" : " using eBay's standard fee"}. It&rsquo;s never
        added to your reports.
      </p>
      {missingOrder.length ? (
        <div className="mt-3">
          <NextMissingButton itemId={missingOrder[0]} count={missingOrder.length} />
        </div>
      ) : null}
    </section>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "negative" }) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] text-muted">{label}</p>
      <p className={`num text-lg font-semibold ${tone === "negative" ? "text-negative" : ""}`}>{value}</p>
      {hint ? <p className="text-[12px] leading-tight text-muted">{hint}</p> : null}
    </div>
  );
}

function ListingRow({ row, ctx, costsReady }: { row: ListingRowData; ctx: PageContext; costsReady: boolean }) {
  const { listing, est, cost } = row;
  const auction = listing.listing_type === "Chinese";
  const money = ctx.fmt.money;
  const price =
    listing.price === null
      ? "—"
      : listing.currency && listing.currency !== ctx.currency && isCurrency(listing.currency)
        ? formatMoney(toCents(listing.price), listing.currency)
        : ctx.fmt.amount(listing.price);
  const localDate = (iso: string) => ctx.fmt.date(todayIn(ctx.timeZone, new Date(iso)));
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  const meta: string[] = [];
  if (auction) {
    meta.push(plural(listing.bids ?? 0, "bid"));
    if (listing.ends_at) meta.push(`ends ${localDate(listing.ends_at)}`);
  }
  if (listing.watchers) meta.push(`${listing.watchers} watching`);
  meta.push(`${listing.quantity_available ?? 1} available`);
  if (listing.quantity_sold) meta.push(`${listing.quantity_sold} sold`);

  const ageTone =
    row.days === null ? "" : row.days >= 90 ? "text-negative" : row.days >= 60 ? "text-warning-fg" : "text-muted";

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        {listing.image_url ? (
          <Image
            src={listing.image_url}
            alt=""
            width={56}
            height={56}
            unoptimized
            referrerPolicy="no-referrer"
            className="size-14 shrink-0 rounded-lg bg-surface-2 object-cover"
          />
        ) : (
          <div className="grid size-14 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
            <ImageOff size={18} aria-hidden />
          </div>
        )}
        <div className="min-w-0 flex-1">
          {listing.url ? (
            <a
              href={listing.url}
              target="_blank"
              rel="noopener noreferrer"
              className="line-clamp-2 font-medium leading-snug hover:underline"
            >
              {listing.title}
              <ExternalLink size={12} className="ml-1 inline align-baseline text-muted/70" aria-label="(opens eBay)" />
            </a>
          ) : (
            <p className="line-clamp-2 font-medium leading-snug">{listing.title}</p>
          )}
          <p className="mt-0.5 text-[13px] text-muted">
            {row.days !== null ? (
              <span className={ageTone}>
                {row.days >= 60 ? "● " : ""}
                {plural(row.days, "day")} listed
                {row.firstDays !== null ? ` (first listed ${row.firstDays} days ago)` : ""}
              </span>
            ) : null}
            {row.days !== null ? " · " : ""}
            {meta.join(" · ")}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="num font-medium">{price}</p>
          {auction ? <Badge tone="accent">Auction</Badge> : null}
        </div>
      </div>

      {costsReady ? (
        <div className="mt-2 flex items-center justify-between gap-3 pl-[4.25rem]">
          {cost ? (
            <p className="num min-w-0 text-[13px]">
              <span className="text-muted">Cost </span>
              {est.unitCost !== null ? money(est.unitCost) : "all sold"}
              {est.profit !== null && row.sameCurrency ? (
                <>
                  <span className="text-muted"> · Est. profit </span>
                  <span className={est.profit < 0 ? "text-negative" : "text-positive"}>{money(est.profit)}</span>
                  <span className="text-muted"> · ROI </span>
                  <span className={est.profit < 0 ? "text-negative" : ""}>
                    {est.roiBps === null ? "—" : `${(est.roiBps / 100).toFixed(0)}%`}
                  </span>
                </>
              ) : null}
              {est.stockCost === null && est.unitCost !== null ? (
                <span className="block text-muted">Cost covers {est.coveredUnits} of {listing.quantity_available ?? 1} available</span>
              ) : null}
            </p>
          ) : (
            <p className="text-[13px] text-muted">No purchase cost yet</p>
          )}
          <CostButton itemId={listing.item_id} label={cost ? "Edit cost" : "Add cost"} primary={!cost} />
        </div>
      ) : null}
    </li>
  );
}
