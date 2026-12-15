import type { EbayConfig } from "./config";
import type { EbayOrder } from "./orders";

type FetchLike = typeof fetch;

export class EbayApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "EbayApiError";
  }
}

async function ebayGet<T>(url: string, accessToken: string, fetchImpl: FetchLike): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new EbayApiError("Couldn't reach eBay. It'll try again next time.", 0);
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // handled below
  }
  if (!res.ok) {
    const first = (json as { errors?: { message?: string; longMessage?: string }[] } | null)?.errors?.[0];
    const said = first?.longMessage || first?.message;
    if (res.status === 401) throw new EbayApiError("eBay didn't accept the sign-in.", 401);
    if (res.status === 429) throw new EbayApiError("eBay says the site is asking too often. It'll try again later.", 429);
    throw new EbayApiError(said ? `eBay said: “${said}”` : `eBay sent back an error (HTTP ${res.status}).`, res.status);
  }
  if (json === null) throw new EbayApiError("eBay sent back something that wasn't data.", res.status);
  return json as T;
}

export type OrdersPage = { orders: EbayOrder[]; total: number; offset: number; limit: number };

export const ORDERS_PAGE_SIZE = 200;

/**
 * One page of orders. `filter` is eBay's filter, e.g.
 * creationdate:[2026-01-01T00:00:00.000Z..2026-02-01T00:00:00.000Z]
 */
export async function getOrdersPage(
  config: EbayConfig,
  accessToken: string,
  filter: string,
  offset: number,
  fetchImpl: FetchLike = fetch,
): Promise<OrdersPage> {
  const url =
    `${config.hosts.api}/sell/fulfillment/v1/order` +
    `?filter=${encodeURIComponent(filter)}&limit=${ORDERS_PAGE_SIZE}&offset=${offset}`;
  const page = await ebayGet<{ orders?: EbayOrder[]; total?: number; offset?: number; limit?: number }>(
    url,
    accessToken,
    fetchImpl,
  );
  return {
    orders: page.orders ?? [],
    total: page.total ?? 0,
    offset: page.offset ?? offset,
    limit: page.limit ?? ORDERS_PAGE_SIZE,
  };
}

/** The seller's eBay username and user ID. */
export async function getEbayUser(
  config: EbayConfig,
  accessToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ username: string | null; userId: string | null }> {
  const user = await ebayGet<{ username?: string; userId?: string }>(
    `${config.hosts.apiz}/commerce/identity/v1/user/`,
    accessToken,
    fetchImpl,
  );
  return { username: user.username ?? null, userId: user.userId ?? null };
}
