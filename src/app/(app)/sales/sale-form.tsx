"use client";

import { useActionState, useRef, useState } from "react";
import {
  FormError,
  MoneyField,
  NotesField,
  SelectField,
  SubmitButton,
  TextField,
} from "@/components/form-fields";
import { CHANNELS } from "@/lib/constants";
import type { FormState } from "@/lib/form";
import { centsToInput, formatMoney, parseMoneyInput, toCents } from "@/lib/money";
import { saveSale } from "./actions";

export type SaleFormValues = {
  id?: string;
  channel: string;
  title: string;
  sold_on: string;
  item_id: string | null;
  sale_price: number;
  shipping_charged: number;
  fees: number;
  shipping_cost: number;
  refunded: number;
  cost_of_goods: number;
  notes: string;
  ebay_order_id?: string | null;
  ebay_item_id?: string | null;
  /** How many were sold in this sale; empty means one. */
  quantity?: number | null;
  /** Where the item cost came from: an eBay listing, typed in, or an older stock item. */
  cost_source?: string | null;
  /** What eBay's postage labels for this sale came to, when the site last set postage paid. */
  postage_from_ebay?: number | null;
};

export type StockOption = { id: string; name: string; cost: number };

export type ListingOption = {
  itemId: string;
  title: string;
  active: boolean;
  /** Whether a purchase cost has been added to the listing. */
  hasCost: boolean;
  unitsLeft: number;
  /** What the next unit sold from it cost you. */
  nextUnitCents: number | null;
};

const AMOUNT_FIELDS = [
  "sale_price",
  "shipping_charged",
  "fees",
  "shipping_cost",
  "refunded",
  "cost_of_goods",
] as const;

function amountsFrom(sale: SaleFormValues): Record<(typeof AMOUNT_FIELDS)[number], string> {
  return Object.fromEntries(
    AMOUNT_FIELDS.map((k) => [k, centsToInput(toCents(sale[k]))]),
  ) as Record<(typeof AMOUNT_FIELDS)[number], string>;
}

export function SaleForm({
  sale,
  stock,
  listings,
  currency,
  symbol,
}: {
  sale: SaleFormValues;
  stock: StockOption[];
  listings: ListingOption[];
  currency: string;
  symbol: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(saveSale, null);
  const [channel, setChannel] = useState(sale.channel);
  const [itemId, setItemId] = useState(sale.item_id ?? "");
  const [listingId, setListingId] = useState(sale.ebay_item_id ?? "");
  const [quantity, setQuantity] = useState(String(sale.quantity ?? 1));
  // A cost typed in stays; otherwise the listing's cost is used.
  const [useListingCost, setUseListingCost] = useState(
    sale.cost_source === "listing" || (!sale.cost_source && toCents(sale.cost_of_goods) === 0),
  );
  const [amounts, setAmounts] = useState(() => amountsFrom(sale));
  const titleRef = useRef<HTMLInputElement>(null);

  const imported = Boolean(sale.ebay_order_id);
  const item = stock.find((s) => s.id === itemId);
  const listing = item ? undefined : listings.find((l) => l.itemId === listingId);
  const fromListing = Boolean(listingId) && !item && useListingCost;
  const cents = (k: (typeof AMOUNT_FIELDS)[number]) => parseMoneyInput(amounts[k]) ?? 0;
  // What the listing's cost comes to for this sale: as saved, or worked out for a new link.
  const units = imported ? (sale.quantity ?? 1) : Math.max(1, Number.parseInt(quantity, 10) || 1);
  const listingCost =
    sale.cost_source === "listing" && sale.ebay_item_id === listingId && (imported || units === (sale.quantity ?? 1))
      ? toCents(sale.cost_of_goods)
      : listing?.nextUnitCents !== null && listing?.nextUnitCents !== undefined && units <= listing.unitsLeft
        ? listing.nextUnitCents * units
        : null;
  const costOfGoods = item ? toCents(item.cost) : fromListing ? (listingCost ?? 0) : cents("cost_of_goods");
  const income = cents("sale_price") + cents("shipping_charged") - cents("refunded");
  const profit = income - cents("fees") - cents("shipping_cost") - costOfGoods;

  const amountProps = (k: (typeof AMOUNT_FIELDS)[number]) => ({
    value: amounts[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setAmounts((a) => ({ ...a, [k]: e.target.value })),
  });

  return (
    <form action={action} className="space-y-5">
      {sale.id ? <input type="hidden" name="id" value={sale.id} /> : null}
      <FormError state={state} />

      <fieldset>
        <legend className="label">Sold on</legend>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
          {CHANNELS.map((c) => (
            <label
              key={c.key}
              className={`flex h-9 cursor-pointer items-center justify-center rounded-lg text-sm font-medium transition-colors has-focus-visible:ring-2 has-focus-visible:ring-accent ${
                channel === c.key ? "bg-surface text-fg shadow-sm" : "text-muted"
              }`}
            >
              <input
                type="radio"
                name="channel"
                value={c.key}
                checked={channel === c.key}
                onChange={() => setChannel(c.key)}
                className="sr-only"
              />
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>

      {!imported && listings.length > 0 && !item ? (
        <SelectField
          label="Which eBay listing"
          name="listing_item_id"
          state={state}
          value={listingId}
          onChange={(e) => {
            setListingId(e.target.value);
            const picked = listings.find((l) => l.itemId === e.target.value);
            if (picked && titleRef.current && !titleRef.current.value) {
              titleRef.current.value = picked.title;
            }
          }}
          hint="If you sold something you had listed, pick it so what you paid comes across."
        >
          <option value="">Not from a listing</option>
          {listings.map((l) => (
            <option key={l.itemId} value={l.itemId}>
              {l.title}
              {l.active ? "" : " (ended)"}
              {l.hasCost ? "" : " (no cost yet)"}
            </option>
          ))}
        </SelectField>
      ) : null}

      {listingId && !item && !imported ? (
        <TextField
          label="How many sold"
          name="quantity"
          type="number"
          inputMode="numeric"
          min={1}
          max={10000}
          state={state}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
      ) : null}

      {stock.length > 0 && !listingId ? (
        <SelectField
          label="From older stock"
          name="item_id"
          state={state}
          value={itemId}
          onChange={(e) => {
            setItemId(e.target.value);
            const picked = stock.find((s) => s.id === e.target.value);
            if (picked && titleRef.current && !titleRef.current.value) {
              titleRef.current.value = picked.name;
            }
          }}
          hint="Pick the item to count what it cost you and mark it sold."
        >
          <option value="">Not from older stock</option>
          {stock.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({formatMoney(toCents(s.cost), currency)})
            </option>
          ))}
        </SelectField>
      ) : null}

      <TextField
        ref={titleRef}
        label="What sold"
        name="title"
        state={state}
        defaultValue={sale.title}
        placeholder="e.g. Vintage brass lamp"
        maxLength={200}
        required
      />

      <TextField
        label="Date"
        name="sold_on"
        type="date"
        state={state}
        defaultValue={sale.sold_on}
        required
      />

      <div className="grid grid-cols-2 gap-3">
        <MoneyField label="Sale price" name="sale_price" symbol={symbol} state={state} required {...amountProps("sale_price")} />
        <MoneyField label="Postage charged" name="shipping_charged" symbol={symbol} state={state} {...amountProps("shipping_charged")} />
        <MoneyField
          label={channel === "ebay" ? "eBay fees" : "Fees"}
          name="fees"
          symbol={symbol}
          state={state}
          {...amountProps("fees")}
        />
        <MoneyField label="Postage paid" name="shipping_cost" symbol={symbol} state={state} {...amountProps("shipping_cost")} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        {item ? (
          <div>
            <span className="label">Item cost</span>
            <p className="num flex h-11 items-center rounded-xl bg-surface-2 px-3 text-muted">
              {formatMoney(toCents(item.cost), currency)}
            </p>
            <p className="mt-1 text-[13px] text-muted">From older stock</p>
          </div>
        ) : fromListing ? (
          <div>
            <span className="label">Item cost</span>
            <p className="num flex h-11 items-center rounded-xl bg-surface-2 px-3 text-muted">
              {listingCost === null ? "Not known yet" : formatMoney(listingCost, currency)}
            </p>
            <p className="mt-1 text-[13px] text-muted">
              {listingCost === null
                ? "Fills in once you add the cost on Listings"
                : "From the eBay listing"}
            </p>
          </div>
        ) : (
          <MoneyField
            label="Item cost"
            name="cost_of_goods"
            symbol={symbol}
            state={state}
            hint="What you paid for it"
            {...amountProps("cost_of_goods")}
          />
        )}
        <MoneyField
          label="Refunded"
          name="refunded"
          symbol={symbol}
          state={state}
          hint="If you gave money back"
          {...amountProps("refunded")}
        />
      </div>

      {listingId && !item ? (
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="cost_from_listing"
            value="1"
            checked={useListingCost}
            onChange={(e) => setUseListingCost(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
          />
          <span>
            Use the purchase cost from the eBay listing
            <span className="block text-[13px] text-muted">
              Untick to type in a different cost for this sale. Syncing with eBay won&rsquo;t change
              a cost you type in.
            </span>
          </span>
        </label>
      ) : null}

      <NotesField state={state} defaultValue={sale.notes} />

      <div className="card flex items-center justify-between p-4">
        <div>
          <p className="text-sm text-muted">Profit on this sale</p>
          <p className="text-xs text-muted">After fees, postage and item cost</p>
        </div>
        <p
          className={`num text-xl font-semibold ${profit < 0 ? "text-negative" : "text-positive"}`}
          aria-live="polite"
        >
          {formatMoney(profit, currency)}
        </p>
      </div>

      {sale.ebay_order_id ? (
        <p className="text-[13px] text-muted">
          Imported from eBay order {sale.ebay_order_id}
          {sale.ebay_item_id ? (
            <>
              {" "}
              (
              <a
                href={`https://www.ebay.com/itm/${encodeURIComponent(sale.ebay_item_id)}`}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                item {sale.ebay_item_id}
              </a>
              )
            </>
          ) : null}
          . eBay keeps the date, price, postage charged, fees and refunds up to date; the title,
          item cost and notes are yours to change.{" "}
          {sale.postage_from_ebay !== null && sale.postage_from_ebay !== undefined ? (
            <>
              Postage paid came from eBay: your postage labels for this sale cost{" "}
              {formatMoney(toCents(sale.postage_from_ebay), currency)}. If you change it, your
              figure stays unless eBay&rsquo;s label charges change.
            </>
          ) : (
            <>Postage paid fills in by itself when you buy the postage label on eBay.</>
          )}
        </p>
      ) : null}

      <SubmitButton>{sale.id ? "Save changes" : "Save sale"}</SubmitButton>
    </form>
  );
}
