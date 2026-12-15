import { Boxes, ExternalLink, ImageOff, Search } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { DataErrorNotice } from "@/components/data-error-notice";
import { EbaySync } from "@/components/ebay-sync";
import { Badge, EmptyState, LoadingList, PageHeader } from "@/components/ui";
import { ebayConfig, hasListingsAccess } from "@/lib/ebay/config";
import { formatMoney, isCurrency, toCents } from "@/lib/money";
import { todayIn } from "@/lib/periods";
import { getContext, type PageContext } from "@/lib/session";

export const metadata: Metadata = { title: "Listings" };

const SORTS = [
  { key: "newest", label: "Newest", column: "started_at", ascending: false },
  { key: "oldest", label: "Oldest", column: "started_at", ascending: true },
  { key: "watched", label: "Most watched", column: "watchers", ascending: false },
  { key: "price", label: "Highest price", column: "price", ascending: false },
] as const;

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

const stockButton = (
  <Link href="/stock" className="btn btn-secondary h-10 shrink-0 px-3.5 text-sm">
    <Boxes size={17} aria-hidden />
    Stock
  </Link>
);

async function Listings({ searchParams }: Pick<PageProps<"/listings">, "searchParams">) {
  const ctx = await getContext();
  const params = await searchParams;
  const sort = SORTS.find((s) => s.key === params.sort) ?? SORTS[0];
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const header = (subtitle: string) => (
    <PageHeader title="Listings" subtitle={subtitle} action={stockButton} />
  );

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
      "last_synced_at, synced_through, needs_reconnect, last_error, scopes, listings_synced_at, listings_error",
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
    .order(sort.column, { ascending: sort.ascending, nullsFirst: false })
    .order("item_id")
    .limit(5000);
  if (search) query = query.ilike("title", `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const { data: listings, error } = await query;
  if (error) return <DataErrorNotice error={error} />;

  return (
    <>
      {header(summary(listings, ctx, search))}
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

      <form action="/listings" className="relative mb-3" role="search">
        {sort.key !== SORTS[0].key ? <input type="hidden" name="sort" value={sort.key} /> : null}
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
      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4">
        {SORTS.map((s) => {
          const qs = new URLSearchParams();
          if (s.key !== SORTS[0].key) qs.set("sort", s.key);
          if (search) qs.set("q", search);
          const href = qs.size ? `/listings?${qs}` : "/listings";
          return (
            <Link
              key={s.key}
              href={href}
              className="chip"
              aria-current={s.key === sort.key ? "true" : undefined}
              replace
              scroll={false}
            >
              {s.label}
            </Link>
          );
        })}
      </div>

      {listings.length === 0 ? (
        search ? (
          <EmptyState
            title={`No listings match “${search}”`}
            action={
              <Link href="/listings" className="btn btn-secondary">
                Show all listings
              </Link>
            }
          />
        ) : !conn.listings_synced_at ? (
          <EmptyState
            title="Getting your listings from eBay…"
            body="They’ll show up here in a moment."
          />
        ) : (
          <EmptyState
            title="No active listings on eBay"
            body="When you list something on eBay, it shows up here within a few minutes."
          />
        )
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {listings.map((listing) => (
            <ListingRow key={listing.item_id} listing={listing} ctx={ctx} />
          ))}
        </ul>
      )}
    </>
  );
}

/** How many listings there are and what they're listed for in all. */
function summary(listings: Listing[], ctx: PageContext, search: string): string {
  if (!listings.length) return "What you have for sale on eBay";
  const count = `${listings.length} ${search ? "matching" : "active"} ${
    listings.length === 1 ? "listing" : "listings"
  }`;
  // Only add up listings in your books' currency.
  if (listings.some((l) => l.currency && l.currency !== ctx.currency)) return count;
  const cents = listings.reduce(
    (sum, l) => sum + toCents(l.price) * Math.max(l.quantity_available ?? 1, 0),
    0,
  );
  return `${count} · ${ctx.fmt.money(cents)} listed`;
}

function ListingRow({ listing, ctx }: { listing: Listing; ctx: PageContext }) {
  const auction = listing.listing_type === "Chinese";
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
  } else if (listing.started_at) {
    meta.push(`Listed ${localDate(listing.started_at)}`);
  }
  if (listing.watchers) meta.push(`${listing.watchers} watching`);
  if (!auction && listing.quantity_available !== null && listing.quantity_available !== 1) {
    meta.push(`${listing.quantity_available} left`);
  }
  if (listing.quantity_sold) meta.push(`${listing.quantity_sold} sold`);

  const body = (
    <>
      {listing.image_url ? (
        <Image
          src={listing.image_url}
          alt=""
          width={48}
          height={48}
          unoptimized
          referrerPolicy="no-referrer"
          className="size-12 shrink-0 rounded-lg bg-surface-2 object-cover"
        />
      ) : (
        <div className="grid size-12 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
          <ImageOff size={18} aria-hidden />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-medium leading-snug">{listing.title}</p>
        {meta.length ? <p className="mt-0.5 text-[13px] text-muted">{meta.join(" · ")}</p> : null}
      </div>
      <div className="shrink-0 text-right">
        <p className="num font-medium">{price}</p>
        {auction ? <Badge tone="accent">Auction</Badge> : null}
      </div>
    </>
  );

  return (
    <li>
      {listing.url ? (
        <a
          href={listing.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${listing.title}, ${price}, open on eBay`}
          className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2 active:bg-surface-2"
        >
          {body}
          <ExternalLink size={15} className="shrink-0 text-muted/60" aria-hidden />
        </a>
      ) : (
        <div className="flex items-center gap-3 px-4 py-3">{body}</div>
      )}
    </li>
  );
}
