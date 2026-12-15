"use client";

import { ChevronDown, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { ReceiptInput } from "@/components/receipt-input";
import { centsToInput, formatMoney, parseMoneyInput, toCents } from "@/lib/money";
import {
  findPurchases,
  moveListingCost,
  removeListingCost,
  saveListingCost,
  type PurchaseChoice,
} from "./actions";

export type SheetCost = {
  quantity: number;
  cents: number;
  unitsSold: number;
  purchaseId: string;
  /** The purchase was made from this listing, so editing changes it. */
  own: boolean;
  purchasedOn: string;
  source: string;
  description: string;
  notes: string;
  receiptPath: string | null;
  purchaseTotalCents: number;
  est_fees: number | null;
  est_postage: number | null;
  est_buyer_postage: number | null;
  est_packaging: number | null;
  est_ads: number | null;
  manualSales: number;
};

export type SheetListing = {
  itemId: string;
  title: string;
  priceCents: number | null;
  available: number;
  sold: number;
  cost: SheetCost | null;
};

type Ctx = { open: (itemId: string) => void };
const SheetContext = createContext<Ctx>({ open: () => {} });

export function CostSheetProvider({
  listings,
  missingOrder,
  userId,
  currency,
  today,
  defaultsNote,
  children,
}: {
  listings: SheetListing[];
  /** Listings without a cost, in the order shown, for "Save and next". */
  missingOrder: string[];
  userId: string;
  currency: string;
  today: string;
  defaultsNote: string;
  children: ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [requestId, setRequestId] = useState("");
  const open = (itemId: string) => {
    setRequestId(crypto.randomUUID());
    setOpenId(itemId);
  };
  const listing = listings.find((l) => l.itemId === openId) ?? null;
  const next = openId ? missingOrder.find((id) => id !== openId) ?? null : null;

  return (
    <SheetContext.Provider value={{ open }}>
      {children}
      {listing ? (
        <CostSheet
          key={requestId}
          listing={listing}
          requestId={requestId}
          userId={userId}
          currency={currency}
          today={today}
          defaultsNote={defaultsNote}
          nextId={!listing.cost ? next : null}
          onClose={() => setOpenId(null)}
          onNext={(id) => open(id)}
        />
      ) : null}
    </SheetContext.Provider>
  );
}

export function CostButton({ itemId, label, primary }: { itemId: string; label: string; primary?: boolean }) {
  const { open } = useContext(SheetContext);
  return (
    <button
      type="button"
      onClick={() => open(itemId)}
      className={`btn h-9 px-3 text-sm ${primary ? "btn-primary" : "btn-secondary"}`}
    >
      {primary ? <Plus size={16} aria-hidden /> : null}
      {label}
    </button>
  );
}

/** Opens the first listing missing a cost. */
export function NextMissingButton({ itemId, count }: { itemId: string; count: number }) {
  const { open } = useContext(SheetContext);
  return (
    <button type="button" onClick={() => open(itemId)} className="btn btn-primary h-10 w-full text-sm">
      Add missing costs ({count})
    </button>
  );
}

const money = (cents: number, currency: string) => formatMoney(cents, currency);

function CostSheet({
  listing,
  requestId,
  userId,
  currency,
  today,
  defaultsNote,
  nextId,
  onClose,
  onNext,
}: {
  listing: SheetListing;
  requestId: string;
  userId: string;
  currency: string;
  today: string;
  defaultsNote: string;
  nextId: string | null;
  onClose: () => void;
  onNext: (itemId: string) => void;
}) {
  const router = useRouter();
  const c = listing.cost;
  const [mode, setMode] = useState<"new" | "link">(c && !c.own ? "link" : "new");
  const startQty = c?.quantity ?? Math.max(listing.available + listing.sold, 1);
  const [quantity, setQuantity] = useState(String(startQty));
  const [total, setTotal] = useState(c ? centsToInput(c.cents) || "0.00" : "");
  const [each, setEach] = useState(c && c.quantity ? centsToInput(Math.floor(c.cents / c.quantity)) : "");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [goNext, setGoNext] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLInputElement>("input:not([type=hidden]):not([type=radio])")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const qty = Number(quantity);
  const totalCents = parseMoneyInput(total);
  const validQty = Number.isInteger(qty) && qty >= 1;

  function submit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const result = await saveListingCost(formData);
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      router.refresh();
      if (goNext && nextId) onNext(nextId);
      else onClose();
    });
  }

  function remove() {
    setError(null);
    startTransition(async () => {
      const result = await removeListingCost(listing.itemId);
      if (!result.ok) return setError(result.error);
      router.refresh();
      onClose();
    });
  }

  const fe = (name: string) =>
    fieldErrors[name] ? <p className="mt-1 text-sm text-negative">{fieldErrors[name]}</p> : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cost-sheet-title"
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="cost-sheet-title" className="font-semibold">
              {c ? "Purchase cost" : "Add cost"}
            </h2>
            <p className="line-clamp-2 text-sm text-muted">{listing.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-2"
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 text-sm" role="tablist">
          {(
            [
              ["new", c?.own ? "This listing's purchase" : "New purchase"],
              ["link", "Existing purchase"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              onClick={() => setMode(key)}
              className={`h-9 rounded-lg font-medium ${mode === key ? "bg-surface shadow-sm" : "text-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>

        <form action={submit} className="space-y-4">
          <input type="hidden" name="item_id" value={listing.itemId} />
          <input type="hidden" name="mode" value={mode} />
          <input type="hidden" name="request_id" value={requestId} />

          {mode === "new" ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="What you paid in all" error={fe("total_cost")}>
                  <input
                    name="total_cost"
                    className="input"
                    inputMode="decimal"
                    value={total}
                    placeholder="0.00"
                    onChange={(e) => {
                      setTotal(e.target.value);
                      const t = parseMoneyInput(e.target.value);
                      if (t !== null && validQty) setEach(centsToInput(Math.floor(t / qty)));
                    }}
                    required
                  />
                </Field>
                <Field label="Date bought" error={fe("purchased_on")}>
                  <input name="purchased_on" type="date" className="input" defaultValue={c?.own ? c.purchasedOn : today} required />
                </Field>
                <Field label="How many" error={fe("quantity")}>
                  <input
                    name="quantity"
                    className="input"
                    inputMode="numeric"
                    value={quantity}
                    onChange={(e) => {
                      setQuantity(e.target.value);
                      const n = Number(e.target.value);
                      if (totalCents !== null && Number.isInteger(n) && n >= 1) setEach(centsToInput(Math.floor(totalCents / n)));
                    }}
                  />
                </Field>
                <Field label="Cost each">
                  <input
                    className="input"
                    inputMode="decimal"
                    value={each}
                    aria-describedby="each-hint"
                    onChange={(e) => {
                      setEach(e.target.value);
                      const u = parseMoneyInput(e.target.value);
                      if (u !== null && validQty) setTotal(centsToInput(u * qty) || "0.00");
                    }}
                  />
                </Field>
              </div>
              {validQty && qty > 1 && totalCents !== null && totalCents % qty !== 0 ? (
                <p id="each-hint" className="text-[13px] text-muted">
                  {money(totalCents, currency)} doesn&rsquo;t split evenly, so{" "}
                  {totalCents % qty === 1 ? "the first one costs" : `the first ${totalCents % qty} cost`} a cent more.
                  It always adds up to {money(totalCents, currency)}.
                </p>
              ) : null}
              <details className="group rounded-xl border border-line">
                <summary className="flex cursor-pointer items-center justify-between px-3 py-2.5 text-sm font-medium">
                  More details (optional)
                  <ChevronDown size={16} className="text-muted transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="space-y-3 px-3 pb-3">
                  <Field label="Where from">
                    <input name="source" className="input" defaultValue={c?.own ? c.source : ""} placeholder="e.g. Garage sale" maxLength={200} />
                  </Field>
                  <Field label="Description">
                    <input name="description" className="input" defaultValue={c?.own ? c.description : listing.title} maxLength={300} />
                  </Field>
                  <ReceiptInput userId={userId} initialPath={c?.own ? c.receiptPath : null} initialUrl={null} />
                  <Field label="Notes">
                    <textarea name="notes" className="input" rows={2} defaultValue={c?.own ? c.notes : ""} maxLength={2000} />
                  </Field>
                </div>
              </details>
            </>
          ) : (
            <LinkPurchase
              currency={currency}
              current={c && !c.own ? c : null}
              quantity={quantity}
              setQuantity={setQuantity}
              fe={fe}
              defaultQty={startQty}
            />
          )}

          <details className="group rounded-xl border border-line">
            <summary className="flex cursor-pointer items-center justify-between px-3 py-2.5 text-sm font-medium">
              Profit estimate (optional)
              <ChevronDown size={16} className="text-muted transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="px-3 pb-3">
              <p className="mb-3 text-[13px] text-muted">{defaultsNote} Fill these in to use your own figures for one sale.</p>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    ["est_fees", "eBay fees"],
                    ["est_postage", "Postage you pay"],
                    ["est_buyer_postage", "Postage buyer pays"],
                    ["est_packaging", "Packaging"],
                    ["est_ads", "Promoted listing fee"],
                  ] as const
                ).map(([name, label]) => (
                  <Field key={name} label={label} error={fe(name)}>
                    <input
                      name={name}
                      className="input"
                      inputMode="decimal"
                      placeholder="Usual"
                      defaultValue={c?.[name] != null ? centsToInput(toCents(c[name])) || "0.00" : ""}
                    />
                  </Field>
                ))}
              </div>
            </div>
          </details>

          {c && c.manualSales > 0 ? (
            <label className="flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning-fg">
              <input type="checkbox" name="replace_manual" className="mt-0.5 h-4 w-4" />
              <span>
                You typed in the cost on {c.manualSales} {c.manualSales === 1 ? "sale" : "sales"} of this item, so{" "}
                {c.manualSales === 1 ? "it keeps" : "they keep"} your figure. Tick to use this purchase cost instead.
              </span>
            </label>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-xl bg-negative/10 p-3 text-sm text-negative">
              {error}
            </p>
          ) : null}

          <div className="flex flex-col gap-2">
            <button type="submit" disabled={pending} onClick={() => setGoNext(false)} className="btn btn-primary w-full">
              {pending ? "Saving…" : "Save"}
            </button>
            {nextId ? (
              <button type="submit" disabled={pending} onClick={() => setGoNext(true)} className="btn btn-secondary w-full">
                Save and next missing cost
              </button>
            ) : null}
            {c && c.unitsSold === 0 ? (
              <button type="button" disabled={pending} onClick={remove} className="btn btn-danger w-full">
                Remove this cost
              </button>
            ) : null}
          </div>
          {mode === "new" && !c ? (
            <p className="text-[13px] text-muted">
              Saving adds this to Purchases once. When it sells, the cost goes onto the sale by itself.
            </p>
          ) : null}
          {c && c.unitsSold < c.quantity ? (
            <p className="text-[13px] text-muted">
              Sold it in person instead?{" "}
              <Link href={`/sales/new?listing=${listing.itemId}`} className="text-accent underline">
                Record the sale
              </Link>{" "}
              and pick this listing, so its cost comes across.
            </p>
          ) : null}
        </form>
      </div>
    </div>
  );
}

function LinkPurchase({
  currency,
  current,
  quantity,
  setQuantity,
  fe,
  defaultQty,
}: {
  currency: string;
  current: SheetCost | null;
  quantity: string;
  setQuantity: (v: string) => void;
  fe: (name: string) => ReactNode;
  defaultQty: number;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PurchaseChoice[] | null>(null);
  const [picked, setPicked] = useState<PurchaseChoice | null>(null);
  const [cost, setCost] = useState(current ? centsToInput(current.cents) || "0.00" : "");
  const [searching, startSearch] = useTransition();
  const seq = useRef(0);

  function search(q: string) {
    const mine = ++seq.current;
    startSearch(async () => {
      const found = await findPurchases(q);
      if (mine !== seq.current) return;
      setResults(found);
      if (current && !picked) setPicked(found.find((p) => p.id === current.purchaseId) ?? null);
    });
  }

  useEffect(() => {
    search("");
    // Load the latest purchases once when the tab opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickedId = picked?.id ?? current?.purchaseId ?? "";
  // This listing's current share doesn't count against what's left.
  const ownShare = current && pickedId === current.purchaseId ? current.cents : 0;
  const totalCents = picked ? toCents(picked.total) : current?.purchaseTotalCents ?? 0;
  const assignedCents = picked ? toCents(picked.assigned) - ownShare : 0;
  const leftCents = Math.max(totalCents - assignedCents, 0);
  const costCents = parseMoneyInput(cost);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          className="input pl-9"
          placeholder="Search your purchases"
          aria-label="Search your purchases"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            search(e.target.value);
          }}
        />
      </div>
      <input type="hidden" name="purchase_id" value={pickedId} />
      {fe("purchase_id")}
      <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-xl border border-line" aria-busy={searching}>
        {results === null ? (
          <li className="p-3 text-sm text-muted">Loading your purchases…</li>
        ) : results.length === 0 ? (
          <li className="p-3 text-sm text-muted">No purchases found.</li>
        ) : (
          results.map((p) => {
            const share = current && p.id === current.purchaseId ? current.cents : 0;
            const left = Math.max(toCents(p.total) - toCents(p.assigned) + share, 0);
            return (
              <li key={p.id}>
                <label className="flex cursor-pointer items-start gap-2.5 p-3 text-sm has-checked:bg-accent-soft">
                  <input
                    type="radio"
                    name="purchase_pick"
                    className="mt-1 h-4 w-4"
                    checked={pickedId === p.id}
                    onChange={() => {
                      setPicked(p);
                      if (!cost) setCost(centsToInput(left) || "0.00");
                      if (!quantity) setQuantity(String(defaultQty));
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.description || p.source || "Purchase"}</span>
                    <span className="block text-[13px] text-muted">
                      {p.purchased_on}
                      {p.source && p.description ? ` · ${p.source}` : ""} · {money(toCents(p.total), currency)} ·{" "}
                      {money(left, currency)} left
                    </span>
                  </span>
                </label>
              </li>
            );
          })
        )}
      </ul>
      {pickedId ? (
        <>
          <p className="text-[13px] text-muted">
            {money(assignedCents, currency)} of {money(totalCents, currency)} already assigned ·{" "}
            <span className="font-medium text-fg">{money(leftCents, currency)} left</span>
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cost for this listing" error={fe("cost")}>
              <input name="cost" className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
            </Field>
            <Field label="How many" error={fe("quantity")}>
              <input name="quantity" className="input" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </Field>
          </div>
          {costCents !== null && costCents > leftCents ? (
            <p className="text-sm text-negative">That&rsquo;s more than the {money(leftCents, currency)} left of this purchase.</p>
          ) : null}
          <button type="button" className="text-sm text-accent" onClick={() => setCost(centsToInput(leftCents) || "0.00")}>
            Use all that&rsquo;s left ({money(leftCents, currency)})
          </button>
        </>
      ) : null}
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {error}
    </label>
  );
}

/** Ended listings with stock left: move the cost to the new listing. */
export function MoveCost({
  fromItemId,
  targets,
}: {
  fromItemId: string;
  targets: { itemId: string; title: string }[];
}) {
  const router = useRouter();
  const [to, setTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (!targets.length) {
    return <p className="text-[13px] text-muted">Relist it on eBay, then move its cost to the new listing here.</p>;
  }
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <select
          className="input h-10 min-w-0 flex-1 text-sm"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          aria-label="New listing for this item"
        >
          <option value="">Relisted as…</option>
          {targets.map((t) => (
            <option key={t.itemId} value={t.itemId}>
              {t.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!to || pending}
          className="btn btn-secondary h-10 shrink-0 px-3 text-sm"
          onClick={() =>
            startTransition(async () => {
              const r = await moveListingCost(fromItemId, to);
              if (!r.ok) setError(r.error);
              else router.refresh();
            })
          }
        >
          {pending ? "Moving…" : "Move cost"}
        </button>
      </div>
      {error ? <p className="mt-1 text-sm text-negative">{error}</p> : null}
    </div>
  );
}
