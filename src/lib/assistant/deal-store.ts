"use client";

// The deal you're working on, kept in this browser tab only (sessionStorage).
// It's never saved to your books or sent anywhere, and it's cleared when you
// sign out, start a new listing or close the tab.

import { useSyncExternalStore } from "react";

export type ManualSale = { id: string; amount: string; soldOn: string; listedOn: string };

export type ResaleSource = "my-sales" | "ebay-market" | "estimate" | "";

export type DealDraft = {
  /** Changes whenever you switch to a different item. */
  id: string;
  currency: string;
  name: string;
  barcode: string;
  condition: string;
  /** Currency written in the listing, if it said. */
  listingCurrency: string;
  /** Set once the pictures have been read. */
  searched: boolean;
  /** The words found in the pictures. */
  listingText: string;
  flags: { kind: string; message: string; words: string }[];
  confirmed: Record<string, boolean>;
  question: string;
  asking: string;
  offer: string;
  buyingExtras: string;
  fees: string;
  postage: string;
  packaging: string;
  ads: string;
  other: string;
  sellingTotal: string;
  resaleSource: ResaleSource;
  /** Summary of the last "My sales" search, for this item only. */
  mySales: { count: number; medianCents: number | null; from: string; to: string } | null;
  estimate: string;
  manualSales: ManualSale[];
  minRoi: string;
  minProfit: string;
};

const KEY = "resale-ledger:deal";
const PREFIX = "resale-ledger:";

export function emptyDraft(currency: string): DealDraft {
  return {
    id: "",
    currency,
    name: "",
    barcode: "",
    condition: "",
    listingCurrency: "",
    searched: false,
    listingText: "",
    flags: [],
    confirmed: {},
    question: "",
    asking: "",
    offer: "",
    buyingExtras: "",
    fees: "",
    postage: "",
    packaging: "",
    ads: "",
    other: "",
    sellingTotal: "",
    resaleSource: "",
    mySales: null,
    estimate: "",
    manualSales: [],
    minRoi: "",
    minProfit: "",
  };
}

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
}

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cached: DealDraft | null = null;

function read(): DealDraft | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      cached = raw ? (JSON.parse(raw) as DealDraft) : null;
    } catch {
      cached = null;
    }
  }
  return cached;
}

function notify() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function saveDraft(draft: DealDraft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...draft, id: draft.id || newId() }));
  } catch {
    // Private browsing with storage full: the page still works, it just won't remember.
  }
  notify();
}

/** Updates the deal only if it's still the same item, so a late answer can't land on a new one. */
export function patchDraft(id: string, patch: Partial<DealDraft>) {
  const current = read();
  if (!current || current.id !== id) return;
  saveDraft({ ...current, ...patch });
}

export function clearDraft() {
  clearAssistantStorage();
  notify();
}

/** Removes everything the analyzer and assistant kept in this tab. */
export function clearAssistantStorage() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    // Nothing to clear.
  }
}

export function useDealDraft(): DealDraft | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
