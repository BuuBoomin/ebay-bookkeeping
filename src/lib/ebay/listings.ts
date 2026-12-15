import { XMLParser } from "fast-xml-parser";
import { EbayApiError } from "./api";
import type { EbayConfig } from "./config";

// Active listings come from eBay's Trading API (GetMyeBaySelling), which
// covers listings made anywhere: the eBay app, the website or other tools.
// It speaks XML rather than JSON.

/** The Trading API version these requests are written for. */
export const TRADING_COMPATIBILITY_LEVEL = "1451";

const MINUTE = 60_000;

/** Listings per page: eBay's most. */
export const LISTINGS_PAGE_SIZE = 200;

/** Trading calls name the eBay site by number rather than marketplace ID. */
const TRADING_SITE_IDS: Record<string, string> = {
  EBAY_US: "0",
  EBAY_CA: "2",
  EBAY_GB: "3",
  EBAY_AU: "15",
  EBAY_AT: "16",
  EBAY_BE: "23",
  EBAY_FR: "71",
  EBAY_DE: "77",
  EBAY_MOTORS_US: "100",
  EBAY_IT: "101",
  EBAY_NL: "146",
  EBAY_ES: "186",
  EBAY_CH: "193",
  EBAY_HK: "201",
  EBAY_IN: "203",
  EBAY_IE: "205",
  EBAY_MY: "207",
  EBAY_PH: "211",
  EBAY_PL: "212",
  EBAY_SG: "216",
};

/** The Trading API's site number for a marketplace, or the US site if unknown. */
export function tradingSiteId(marketplaceId: string | null | undefined): string {
  return TRADING_SITE_IDS[marketplaceId ?? ""] ?? "0";
}

/** A listing as saved by ebay_save_listings. */
export type ListingRow = {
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
  sku: string | null;
};

export type ListingsPage = { listings: ListingRow[]; totalPages: number; totalEntries: number };

export function activeListingsRequest(page: number, perPage = LISTINGS_PAGE_SIZE): string {
  return (
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<GetMyeBaySellingRequest xmlns="urn:ebay:apis:eBLBaseComponents">` +
    `<ActiveList><Include>true</Include><Sort>StartTimeDescending</Sort>` +
    `<Pagination><EntriesPerPage>${Math.trunc(perPage)}</EntriesPerPage>` +
    `<PageNumber>${Math.trunc(page)}</PageNumber></Pagination></ActiveList>` +
    `<ErrorLanguage>en_GB</ErrorLanguage><WarningLevel>Low</WarningLevel>` +
    `</GetMyeBaySellingRequest>`
  );
}

const parser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  // Keep item numbers exactly as eBay sent them.
  parseTagValue: false,
  isArray: (name, jpath) =>
    String(jpath).endsWith("ItemArray.Item") || name === "Errors" || name === "PictureURL",
});

type Xml = Record<string, unknown>;
type Money = string | { "#text"?: string; "@_currencyID"?: string };

type TradingItem = {
  ItemID?: string;
  Title?: string;
  SKU?: string;
  ListingType?: string;
  Quantity?: string;
  QuantityAvailable?: string;
  WatchCount?: string;
  TimeLeft?: string;
  BuyItNowPrice?: Money;
  ListingDetails?: { StartTime?: string; EndTime?: string; ViewItemURL?: string };
  SellingStatus?: { CurrentPrice?: Money; BidCount?: string; QuantitySold?: string };
  PictureDetails?: { GalleryURL?: string; PictureURL?: string[] };
};

type TradingError = {
  ShortMessage?: string;
  LongMessage?: string;
  ErrorCode?: string;
  SeverityCode?: string;
};

/** eBay's error numbers for a sign-in it won't take (invalid or expired). */
const AUTH_ERRORS = new Set([931, 932, 16110, 17470, 21916984, 21916013, 21917053]);
/** eBay's error number for going over the call limit. */
const LIMIT_ERRORS = new Set([518]);

/** Reads one page of GetMyeBaySelling's reply. Throws EbayApiError if eBay said no. */
export function parseActiveListings(xml: string): ListingsPage {
  let doc: Xml;
  try {
    doc = parser.parse(xml) as Xml;
  } catch {
    throw new EbayApiError("eBay sent back something that wasn't data.", 0);
  }
  const reply = doc.GetMyeBaySellingResponse as Xml | undefined;
  if (!reply) throw new EbayApiError("eBay sent back something that wasn't data.", 0);

  const ack = String(reply.Ack ?? "");
  const errors = ((reply.Errors as TradingError[] | undefined) ?? []).filter(
    (e) => e.SeverityCode !== "Warning",
  );
  if (ack !== "Success" && ack !== "Warning") {
    throw tradingError(errors);
  }

  const active = reply.ActiveList as Xml | undefined;
  const items = ((active?.ItemArray as Xml | undefined)?.Item as TradingItem[] | undefined) ?? [];
  const pagination = (active?.PaginationResult as Xml | undefined) ?? {};
  const timestamp = Date.parse(String(reply.Timestamp ?? "")) || Date.now();
  return {
    listings: items.map((item) => itemToListing(item, timestamp)).filter((l): l is ListingRow => l !== null),
    totalPages: whole(pagination.TotalNumberOfPages) ?? 0,
    totalEntries: whole(pagination.TotalNumberOfEntries) ?? items.length,
  };
}

function tradingError(errors: TradingError[]): EbayApiError {
  const codes = errors.map((e) => Number(e.ErrorCode)).filter(Number.isFinite);
  const said = errors[0]?.LongMessage || errors[0]?.ShortMessage || "";
  if (codes.some((c) => AUTH_ERRORS.has(c)) || (/token/i.test(said) && /invalid|expired|not valid/i.test(said))) {
    return new EbayApiError("eBay didn't accept the sign-in.", 401, codes);
  }
  if (codes.some((c) => LIMIT_ERRORS.has(c))) {
    return new EbayApiError("eBay says the site is asking too often. It'll try again later.", 429, codes);
  }
  if (/permission|scope|not authori[sz]ed|insufficient/i.test(said)) {
    return new EbayApiError(`eBay said: “${said}”`, 403, codes);
  }
  return new EbayApiError(
    said ? `eBay said: “${said}”` : "eBay couldn't send your listings right now.",
    400,
    codes,
  );
}

/** One listing from GetMyeBaySelling, or null if it has no item number or title. */
export function itemToListing(item: TradingItem, timestamp: number): ListingRow | null {
  const itemId = text(item.ItemID);
  const title = text(item.Title);
  if (!itemId || !title) return null;

  const current = money(item.SellingStatus?.CurrentPrice);
  const buyItNow = money(item.BuyItNowPrice);
  const isAuction = item.ListingType === "Chinese";
  // An auction shows its current bid; a Buy It Now listing its price.
  const price = current ?? buyItNow;
  const sold = whole(item.SellingStatus?.QuantitySold);
  const quantity = whole(item.Quantity);
  const available =
    whole(item.QuantityAvailable) ?? (quantity !== null ? Math.max(quantity - (sold ?? 0), 0) : null);
  const timeLeft = durationMs(item.TimeLeft);
  // eBay gives the time left; rounded to the minute so the end time doesn't
  // shift by a few milliseconds from one check to the next.
  const endsAt =
    isoDate(item.ListingDetails?.EndTime) ??
    (timeLeft !== null
      ? new Date(Math.round((timestamp + timeLeft) / MINUTE) * MINUTE).toISOString()
      : null);

  return {
    item_id: itemId,
    title,
    price: price?.value ?? null,
    currency: price?.currency ?? null,
    quantity_available: available,
    quantity_sold: sold,
    watchers: whole(item.WatchCount) ?? 0,
    bids: isAuction ? (whole(item.SellingStatus?.BidCount) ?? 0) : null,
    listing_type: text(item.ListingType),
    started_at: isoDate(item.ListingDetails?.StartTime),
    ends_at: endsAt,
    url: webAddress(item.ListingDetails?.ViewItemURL) ?? `https://www.ebay.com/itm/${encodeURIComponent(itemId)}`,
    image_url: webAddress(item.PictureDetails?.GalleryURL) ?? webAddress(item.PictureDetails?.PictureURL?.[0]),
    sku: text(item.SKU),
  };
}

function text(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value).trim();
  return s ? s : null;
}

function whole(value: unknown): number | null {
  const s = text(value);
  if (s === null || !/^-?\d+$/.test(s)) return null;
  return Number(s);
}

function money(value: Money | undefined): { value: number; currency: string | null } | null {
  if (value === undefined) return null;
  const amount = Number(typeof value === "string" ? value : value["#text"]);
  if (!Number.isFinite(amount)) return null;
  const currency = typeof value === "string" ? null : (text(value["@_currencyID"]) ?? null);
  return { value: Math.round(amount * 100) / 100, currency };
}

function isoDate(value: unknown): string | null {
  const s = text(value);
  if (!s) return null;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** Only ordinary web addresses, so a link or picture can't run anything. */
function webAddress(value: unknown): string | null {
  const s = text(value);
  if (!s) return null;
  try {
    const url = new URL(s);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** eBay's time left, e.g. P6DT23H59M58S, in milliseconds. */
export function durationMs(value: unknown): number | null {
  const s = text(value);
  const m = s?.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!m || s === "P" || s === "PT") return null;
  const [, d = "0", h = "0", min = "0", sec = "0"] = m;
  return ((Number(d) * 24 + Number(h)) * 60 + Number(min)) * 60_000 + Math.round(Number(sec) * 1000);
}

/**
 * One page (from 1) of the seller's active listings, newest first. The access
 * token is the seller's own eBay sign-in.
 */
export async function getActiveListingsPage(
  config: EbayConfig,
  accessToken: string,
  { page, marketplaceId }: { page: number; marketplaceId: string | null },
  fetchImpl: typeof fetch = fetch,
): Promise<ListingsPage> {
  let res: Response;
  try {
    res = await fetchImpl(`${config.hosts.api}/ws/api.dll`, {
      method: "POST",
      headers: {
        "Content-Type": "text/xml",
        Accept: "text/xml",
        "X-EBAY-API-CALL-NAME": "GetMyeBaySelling",
        "X-EBAY-API-COMPATIBILITY-LEVEL": TRADING_COMPATIBILITY_LEVEL,
        "X-EBAY-API-SITEID": tradingSiteId(marketplaceId),
        "X-EBAY-API-IAF-TOKEN": accessToken,
      },
      body: activeListingsRequest(page),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new EbayApiError("Couldn't reach eBay. It'll try again next time.", 0);
  }
  const body = await res.text();
  if (res.status === 401) throw new EbayApiError("eBay didn't accept the sign-in.", 401);
  if (res.status === 429) {
    throw new EbayApiError("eBay says the site is asking too often. It'll try again later.", 429);
  }
  // eBay usually answers 200 even for errors, with the details in the XML.
  if (!res.ok && !body.includes("GetMyeBaySellingResponse")) {
    throw new EbayApiError(`eBay sent back an error (HTTP ${res.status}).`, res.status);
  }
  return parseActiveListings(body);
}
