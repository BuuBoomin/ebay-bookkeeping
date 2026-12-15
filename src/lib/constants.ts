export const CHANNELS = [
  { key: "ebay", label: "eBay" },
  { key: "in_person", label: "In person" },
  { key: "other", label: "Other" },
] as const;
export type Channel = (typeof CHANNELS)[number]["key"];
export const CHANNEL_KEYS = CHANNELS.map((c) => c.key);

export function channelLabel(key: string): string {
  return CHANNELS.find((c) => c.key === key)?.label ?? key;
}

export const ITEM_STATUSES = [
  { key: "in_stock", label: "In stock" },
  { key: "listed", label: "Listed" },
  { key: "sold", label: "Sold" },
  { key: "written_off", label: "Written off" },
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number]["key"];

/** Statuses a person can choose; "sold" is set by recording a sale. */
export const EDITABLE_ITEM_STATUSES = ["in_stock", "listed", "written_off"] as const;

export function statusLabel(key: string): string {
  return ITEM_STATUSES.find((s) => s.key === key)?.label ?? key;
}

export const EXPENSE_CATEGORIES = [
  "Postage & packaging",
  "Supplies",
  "Fuel & travel",
  "eBay store & subscriptions",
  "Equipment",
  "Phone & internet",
  "Other",
] as const;
