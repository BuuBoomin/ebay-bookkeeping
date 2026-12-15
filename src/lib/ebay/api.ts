import type { EbayConfig } from "./config";
import type { EbayOrder } from "./orders";
import { type SigningKey, signatureHeaders } from "./signature";

type FetchLike = typeof fetch;

export class EbayApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** eBay's error numbers, e.g. 1100 for missing permission. */
    readonly errorIds: number[] = [],
  ) {
    super(message);
    this.name = "EbayApiError";
  }
}

/** eBay wants this request signed (sellers registered in the UK or EU). */
export function isSignatureError(err: unknown): boolean {
  if (!(err instanceof EbayApiError) || err.status < 400 || err.status > 403) return false;
  return err.errorIds.some((id) => id >= 215_000 && id < 215_200) || /signature/i.test(err.message);
}

/** The seller hasn't given the site this permission yet. */
export function isPermissionError(err: unknown): boolean {
  return err instanceof EbayApiError && (err.status === 403 || err.errorIds.includes(1100));
}

type RequestOptions = {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
};

/** Calls eBay and returns the JSON it sent back, or null for "nothing found" (204). */
async function ebayRequest<T>(
  url: string,
  accessToken: string,
  fetchImpl: FetchLike,
  { method = "GET", headers = {}, body }: RequestOptions = {},
): Promise<T | null> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new EbayApiError("Couldn't reach eBay. It'll try again next time.", 0);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // handled below
  }
  if (!res.ok) {
    type EbayError = { errorId?: number; message?: string; longMessage?: string };
    const errors = (json as { errors?: EbayError[] } | null)?.errors ?? [];
    const ids = errors.map((e) => Number(e.errorId)).filter(Number.isFinite);
    const said = errors[0]?.longMessage || errors[0]?.message;
    if (res.status === 401) throw new EbayApiError("eBay didn't accept the sign-in.", 401, ids);
    if (res.status === 429) {
      throw new EbayApiError("eBay says the site is asking too often. It'll try again later.", 429, ids);
    }
    throw new EbayApiError(
      said ? `eBay said: “${said}”` : `eBay sent back an error (HTTP ${res.status}).`,
      res.status,
      ids,
    );
  }
  if (json === null) throw new EbayApiError("eBay sent back something that wasn't data.", res.status);
  return json as T;
}

async function ebayGet<T>(url: string, accessToken: string, fetchImpl: FetchLike): Promise<T> {
  const json = await ebayRequest<T>(url, accessToken, fetchImpl);
  if (json === null) throw new EbayApiError("eBay sent back nothing.", 204);
  return json;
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

/** The seller's eBay username, user ID and the eBay site they're registered on. */
export async function getEbayUser(
  config: EbayConfig,
  accessToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ username: string | null; userId: string | null; marketplaceId: string | null }> {
  const user = await ebayGet<{ username?: string; userId?: string; registrationMarketplaceId?: string }>(
    `${config.hosts.apiz}/commerce/identity/v1/user/`,
    accessToken,
    fetchImpl,
  );
  return {
    username: user.username ?? null,
    userId: user.userId ?? null,
    marketplaceId: user.registrationMarketplaceId ?? null,
  };
}

/** One money record from eBay's Finances API (only the parts the site uses). */
export type EbayTransaction = {
  transactionId?: string;
  transactionType?: string;
  transactionStatus?: string;
  transactionDate?: string;
  bookingEntry?: "CREDIT" | "DEBIT" | string;
  orderId?: string;
  amount?: { value?: string; currency?: string };
  references?: { referenceId?: string; referenceType?: string }[];
  transactionMemo?: string;
};

export type TransactionsPage = { transactions: EbayTransaction[]; total: number };

export const TRANSACTIONS_PAGE_SIZE = 1000;

/**
 * One page of postage label charges and refunds between two times, oldest
 * first. Signed when `signingKey` is given.
 */
export async function getPostageLabelsPage(
  config: EbayConfig,
  accessToken: string,
  {
    from,
    to,
    offset,
    marketplaceId,
    signingKey,
  }: {
    from: Date;
    to: Date;
    offset: number;
    marketplaceId: string | null;
    signingKey: SigningKey | null;
  },
  fetchImpl: FetchLike = fetch,
): Promise<TransactionsPage> {
  const url =
    `${config.hosts.apiz}/sell/finances/v1/transaction` +
    `?filter=${encodeURIComponent("transactionType:{SHIPPING_LABEL}")}` +
    `&filter=${encodeURIComponent(`transactionDate:[${from.toISOString()}..${to.toISOString()}]`)}` +
    `&sort=transactionDate&limit=${TRANSACTIONS_PAGE_SIZE}&offset=${offset}`;
  const headers: Record<string, string> = marketplaceId
    ? { "X-EBAY-C-MARKETPLACE-ID": marketplaceId }
    : {};
  if (signingKey) Object.assign(headers, signatureHeaders({ method: "GET", url, key: signingKey }));
  const page = await ebayRequest<{ transactions?: EbayTransaction[]; total?: number }>(
    url,
    accessToken,
    fetchImpl,
    { headers },
  );
  return { transactions: page?.transactions ?? [], total: page?.total ?? 0 };
}

/**
 * Makes a new Ed25519 signing key for the site with eBay's Key Management API.
 * eBay never shows the private key again, so it's saved (encrypted) straight away.
 */
export async function createSigningKey(
  config: EbayConfig,
  applicationToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<SigningKey & { id: string; expiresAt: Date | null }> {
  const key = await ebayRequest<{
    signingKeyId?: string;
    privateKey?: string;
    jwe?: string;
    expirationTime?: number;
  }>(`${config.hosts.apiz}/developer/key_management/v1/signing_key`, applicationToken, fetchImpl, {
    method: "POST",
    body: JSON.stringify({ signingKeyCipher: "ED25519" }),
  });
  if (!key?.signingKeyId || !key.privateKey || !key.jwe) {
    throw new EbayApiError("eBay didn't send back a signing key.", 0);
  }
  return {
    id: key.signingKeyId,
    privateKey: key.privateKey,
    jwe: key.jwe,
    expiresAt: key.expirationTime ? new Date(key.expirationTime * 1000) : null,
  };
}
