"use client";

import {
  ExternalLink,
  ImagePlus,
  MessageCircle,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CopyField } from "@/components/copy-field";
import { PageHeader } from "@/components/ui";
import type { ExactSalesResult } from "@/lib/assistant/answers";
import {
  analyzeDraft,
  cents,
  manualEvidence,
  MISSING_LABELS,
} from "@/lib/assistant/deal-math";
import {
  clearDraft,
  emptyDraft,
  newId,
  patchDraft,
  saveDraft,
  useDealDraft,
  type DealDraft,
  type ResaleSource,
} from "@/lib/assistant/deal-store";
import { formatRoi } from "@/lib/calculator/deal";
import { extractListing } from "@/lib/calculator/extract";
import { checkBarcode } from "@/lib/calculator/match";
import { readPictures } from "@/lib/calculator/read-pictures";
import {
  estimateResale,
  MIN_SALES,
  NOT_ENOUGH_TIME_DATA,
} from "@/lib/calculator/stats";
import { formatMoney } from "@/lib/money";
import { searchMySales } from "../ask/actions";

type Field = keyof Pick<
  DealDraft,
  | "name"
  | "barcode"
  | "condition"
  | "asking"
  | "offer"
  | "buyingExtras"
  | "fees"
  | "postage"
  | "packaging"
  | "ads"
  | "other"
  | "sellingTotal"
  | "estimate"
  | "minRoi"
  | "minProfit"
>;

export function AnalyzeClient({ currency }: { currency: string }) {
  const stored = useDealDraft();
  const draft = stored ?? emptyDraft(currency);
  const money = (c: number) => formatMoney(c, currency);
  // Pictures stay in this page only: never saved or uploaded.
  const [pictures, setPictures] = useState<
    { id: string; file: File; url: string }[]
  >([]);
  const [reading, setReading] = useState<string | null>(null);
  const picturesRef = useRef(pictures);
  picturesRef.current = pictures;
  useEffect(
    () => () => picturesRef.current.forEach((p) => URL.revokeObjectURL(p.url)),
    [],
  );
  const [salesResult, setSalesResult] = useState<{
    dealId: string;
    key: string;
    result: ExactSalesResult;
  } | null>(null);
  const [searching, startSearch] = useTransition();
  const searchSeq = useRef(0);

  const update = (patch: Partial<DealDraft>) =>
    saveDraft({ ...draft, ...patch });
  const set = (field: Field) => (e: { currentTarget: { value: string } }) =>
    update({
      [field]: e.currentTarget.value,
      // A different name or barcode means the old "My sales" search no longer applies.
      ...(field === "name" || field === "barcode"
        ? {
            mySales: null,
            ...(draft.resaleSource === "my-sales"
              ? { resaleSource: "" as const }
              : {}),
          }
        : {}),
    });

  const a = useMemo(() => analyzeDraft(draft), [draft]);
  const mySales =
    salesResult &&
    salesResult.dealId === draft.id &&
    salesResult.key === `${draft.name}|${draft.barcode}`
      ? salesResult.result
      : null;
  const marketEstimate = useMemo(
    () => estimateResale(manualEvidence(draft), currency),
    [draft, currency],
  );
  const barcode = draft.barcode.trim() ? checkBarcode(draft.barcode) : null;

  function startNew() {
    searchSeq.current++;
    pictures.forEach((p) => URL.revokeObjectURL(p.url));
    setPictures([]);
    setReading(null);
    setSalesResult(null);
    clearDraft();
    saveDraft({ ...emptyDraft(currency), id: newId() });
  }

  function addPictures(files: FileList | null) {
    const added = [...(files ?? [])]
      .filter((f) => f.type.startsWith("image/") || f.type === "")
      .map((file) => ({ id: newId(), file, url: URL.createObjectURL(file) }));
    setPictures((p) => [...p, ...added].slice(0, 10));
  }

  function removePicture(id: string) {
    setPictures((p) => {
      p.filter((x) => x.id === id).forEach((x) => URL.revokeObjectURL(x.url));
      return p.filter((x) => x.id !== id);
    });
  }

  /** Reads every picture, fills in the details, then looks for this item in your sales. */
  async function search() {
    const seq = ++searchSeq.current;
    const dealId = draft.id || newId();
    saveDraft({ ...draft, id: dealId });
    let text = "";
    try {
      text = (
        await readPictures(
          pictures.map((p) => p.file),
          setReading,
        )
      )
        .join("\n\n")
        .trim();
    } catch {
      if (seq === searchSeq.current)
        setReading(
          "Couldn't read the pictures. Check your connection and try again.",
        );
      return;
    }
    if (seq !== searchSeq.current) return;
    setReading(null);
    const x = extractListing(text);
    patchDraft(dealId, {
      searched: true,
      listingText: text,
      name: x.title,
      asking: x.priceCents !== null ? (x.priceCents / 100).toFixed(2) : "",
      condition: x.condition ?? "",
      listingCurrency: x.currency ?? "",
      flags: x.flags,
      confirmed: {},
      question: x.question ?? "",
      mySales: null,
      resaleSource: draft.resaleSource === "my-sales" ? "" : draft.resaleSource,
    });
    if (x.title) lookUpMySales(dealId, x.title, draft.barcode, seq);
  }

  function lookUpMySales(
    dealId: string,
    name: string,
    barcodeText: string,
    seq = ++searchSeq.current,
  ) {
    const key = `${name}|${barcodeText}`;
    startSearch(async () => {
      const result = await searchMySales({ name, barcode: barcodeText });
      // A newer search, or a different item, wins: drop this late answer.
      if (seq !== searchSeq.current) return;
      setSalesResult({ dealId, key, result });
      if (result.status === "ok") {
        const est = estimateResale(
          result.sales.map((s) => ({
            ...s,
            currency: result.currency,
            source: "my-sales" as const,
          })),
          currency,
        );
        patchDraft(dealId, {
          mySales: {
            count: est.count,
            medianCents: est.status === "ok" ? est.medianCents : null,
            from: est.status === "ok" ? est.from : "",
            to: est.status === "ok" ? est.to : "",
          },
          // With enough of your own sales, use them; you can still pick another source.
          ...(est.status === "ok" ? { resaleSource: "my-sales" as const } : {}),
        });
      }
    });
  }

  const researchUrl = `https://www.ebay.com.au/sh/research?marketplace=EBAY-AU&tabName=SOLD&keywords=${encodeURIComponent(
    barcode?.ok ? barcode.digits : draft.name,
  )}`;
  const claims = draft.flags.filter((f) => !draft.confirmed[f.message]);
  const confirmed = draft.flags.filter((f) => draft.confirmed[f.message]);

  return (
    <>
      <PageHeader
        title="Analyze a listing"
        subtitle="A what-if: nothing here changes your books"
        action={
          <button
            type="button"
            onClick={startNew}
            className="btn btn-secondary h-10 px-3 text-sm"
          >
            <RotateCcw size={16} aria-hidden />
            New listing
          </button>
        }
      />

      <Section n={1} title="Pictures of the listing">
        {pictures.length ? (
          <ul className="mb-3 grid grid-cols-3 gap-2">
            {pictures.map((p, i) => (
              <li key={p.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local preview, never uploaded */}
                <img
                  src={p.url}
                  alt={`Picture ${i + 1}`}
                  className="aspect-[3/4] w-full rounded-xl border border-line object-cover object-top"
                />
                <button
                  type="button"
                  onClick={() => removePicture(p.id)}
                  aria-label={`Remove picture ${i + 1}`}
                  className="absolute top-1 right-1 flex h-8 w-8 items-center justify-center rounded-full bg-bg/85 text-fg"
                >
                  <X size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <label className="btn btn-secondary w-full cursor-pointer">
          <ImagePlus size={18} aria-hidden />
          {pictures.length ? "Add more pictures" : "Add pictures"}
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            aria-label="Add pictures"
            onChange={(e) => {
              addPictures(e.currentTarget.files);
              e.currentTarget.value = "";
            }}
          />
        </label>
        <p className="mt-1.5 text-[13px] text-muted">
          Screenshots of the listing work best: the title, price and
          description. Pictures are read on this phone, never uploaded, and
          forgotten when you leave this page.
        </p>
        <button
          type="button"
          onClick={search}
          disabled={
            !pictures.length ||
            (reading !== null && !reading.startsWith("Couldn't"))
          }
          className="btn btn-primary mt-3 h-12 w-full"
        >
          <Search size={18} aria-hidden />
          Search
        </button>
        {reading ? (
          <p className="mt-2 text-sm text-muted" role="status">
            {reading}
          </p>
        ) : null}
        {draft.searched ? (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-muted">
              Words found in the pictures
            </summary>
            <p className="mt-1 whitespace-pre-wrap rounded-xl bg-surface-2 p-3 text-[13px]">
              {draft.listingText ||
                "No words were found. Type the details below."}
            </p>
          </details>
        ) : null}
      </Section>

      {draft.searched ? (
        <>
          <Summary draft={draft} a={a} money={money} />

          <Section n={2} title="Check the details">
            <div className="grid gap-3">
              <TextInput
                label="Exact item name"
                value={draft.name}
                onChange={set("name")}
                hint="Brand, model, variant and size, as it would be listed."
              />
              <TextInput
                label="Barcode (UPC or EAN, optional)"
                value={draft.barcode}
                onChange={set("barcode")}
                inputMode="numeric"
                error={barcode && !barcode.ok ? barcode.reason : undefined}
                hint={barcode?.ok ? `Valid ${barcode.kind}` : undefined}
              />
              <div>
                <label className="label" htmlFor="condition">
                  Condition
                </label>
                <select
                  id="condition"
                  className="input"
                  value={draft.condition}
                  onChange={set("condition")}
                >
                  <option value="">Not sure</option>
                  <option>New</option>
                  <option>Used, like new</option>
                  <option>Used</option>
                  <option>For parts or not working</option>
                </select>
              </div>
              <MoneyInput
                label="Asking price"
                value={draft.asking}
                onChange={set("asking")}
                hint="What the seller wants. Kept even if you offer less."
              />
            </div>

            {a.currencyMismatch ? (
              <p className="mt-3 rounded-xl bg-negative/10 p-3 text-sm text-negative">
                The listing looks like it&rsquo;s in {draft.listingCurrency},
                but your books are in {currency}. Convert the price to{" "}
                {currency} yourself before comparing.
              </p>
            ) : null}

            {draft.flags.length ? (
              <div className="mt-4 grid gap-3">
                <FlagList
                  title="What the seller says"
                  empty="Nothing left to check."
                  flags={claims}
                  checked={false}
                  onToggle={(m) =>
                    update({ confirmed: { ...draft.confirmed, [m]: true } })
                  }
                />
                {confirmed.length ? (
                  <FlagList
                    title="What you've checked"
                    flags={confirmed}
                    checked
                    onToggle={(m) =>
                      update({ confirmed: { ...draft.confirmed, [m]: false } })
                    }
                  />
                ) : null}
                <p className="text-[13px] text-muted">
                  Resale Ledger can&rsquo;t confirm an item is genuine. Check it
                  in person.
                </p>
              </div>
            ) : null}

            {draft.question ? (
              <div className="mt-4">
                <CopyField
                  label="A question to ask the seller"
                  value={draft.question}
                />
                <p className="mt-1 text-[13px] text-muted">
                  Copy it into your chat with the seller. Nothing is sent for
                  you.
                </p>
              </div>
            ) : null}
          </Section>

          <Section n={3} title="What it sells for">
            <h3 className="mb-1 text-sm font-semibold">My sales</h3>
            <button
              type="button"
              onClick={() => lookUpMySales(draft.id, draft.name, draft.barcode)}
              disabled={
                searching || (!draft.name.trim() && !draft.barcode.trim())
              }
              className="btn btn-secondary w-full"
            >
              <Search size={16} aria-hidden />
              {searching ? "Searching your sales…" : "Search my sales again"}
            </button>
            {mySales ? <MySalesResult result={mySales} money={money} /> : null}

            <h3 className="mb-1 mt-5 text-sm font-semibold">eBay market</h3>
            <p className="mb-2 text-[13px] text-muted">
              Resale Ledger can&rsquo;t read eBay&rsquo;s sold prices for you.
              Look them up, then add each sale below (the sold price plus the
              postage the buyer paid). This page remembers what you&rsquo;ve
              typed while you&rsquo;re away.
            </p>
            <div className="grid gap-2">
              <CopyField
                label={barcode?.ok ? "Barcode" : "Exact name"}
                value={barcode?.ok ? barcode.digits : draft.name}
              />
              <a
                href={researchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary w-full"
              >
                Open eBay Product Research{" "}
                <ExternalLink size={14} aria-hidden />
              </a>
            </div>
            <ManualSales
              draft={draft}
              update={update}
              money={money}
              count={marketEstimate.count}
            />

            <fieldset className="mt-5">
              <legend className="mb-2 text-sm font-semibold">
                Expected sale price
              </legend>
              <div className="grid gap-2">
                <SourceOption
                  value="my-sales"
                  current={draft.resaleSource}
                  onPick={(v) => update({ resaleSource: v })}
                  disabled={
                    !draft.mySales || draft.mySales.medianCents === null
                  }
                  label="Median of my sales"
                  detail={
                    draft.mySales?.medianCents != null
                      ? `${money(draft.mySales.medianCents)} from ${draft.mySales.count} sales, ${draft.mySales.from} to ${draft.mySales.to}`
                      : `Needs ${MIN_SALES} of your sales (found ${draft.mySales?.count ?? 0})`
                  }
                />
                <SourceOption
                  value="ebay-market"
                  current={draft.resaleSource}
                  onPick={(v) => update({ resaleSource: v })}
                  disabled={marketEstimate.status !== "ok"}
                  label="Median of eBay sold prices I entered"
                  detail={
                    marketEstimate.status === "ok"
                      ? `${money(marketEstimate.medianCents)} from ${marketEstimate.count} sales, ${marketEstimate.from} to ${marketEstimate.to}`
                      : `Needs ${MIN_SALES} sales (entered ${marketEstimate.count})`
                  }
                />
                <SourceOption
                  value="estimate"
                  current={draft.resaleSource}
                  onPick={(v) => update({ resaleSource: v })}
                  label="My estimate"
                  detail="Your own guess. Answers that use it are marked as a scenario."
                />
                {draft.resaleSource === "estimate" ? (
                  <MoneyInput
                    label="My estimate"
                    value={draft.estimate}
                    onChange={set("estimate")}
                  />
                ) : null}
              </div>
            </fieldset>
          </Section>

          <Section n={4} title="Costs">
            <p className="mb-3 text-[13px] text-muted">
              Leave a box blank if you don&rsquo;t know it yet. Type 0 if
              it&rsquo;s really nothing.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <MoneyInput
                label="Your offer"
                value={draft.offer}
                onChange={set("offer")}
                placeholder={draft.asking || ""}
                hint="Blank uses the asking price"
              />
              <MoneyInput
                label="Pickup and buying costs"
                value={draft.buyingExtras}
                onChange={set("buyingExtras")}
              />
            </div>
            <h3 className="mb-2 mt-4 text-sm font-semibold">Selling costs</h3>
            <MoneyInput
              label="Total selling costs (optional)"
              value={draft.sellingTotal}
              onChange={set("sellingTotal")}
              hint="If you fill this in, it's used instead of the boxes below, so nothing is counted twice."
            />
            <div
              className={`mt-3 grid grid-cols-2 gap-3 ${draft.sellingTotal.trim() ? "opacity-50" : ""}`}
            >
              <MoneyInput
                label="eBay fees"
                value={draft.fees}
                onChange={set("fees")}
              />
              <MoneyInput
                label="Postage to buyer"
                value={draft.postage}
                onChange={set("postage")}
              />
              <MoneyInput
                label="Packaging"
                value={draft.packaging}
                onChange={set("packaging")}
              />
              <MoneyInput
                label="Promoted listing"
                value={draft.ads}
                onChange={set("ads")}
              />
              <MoneyInput
                label="Other"
                value={draft.other}
                onChange={set("other")}
              />
            </div>
          </Section>

          <Section n={5} title="Your goals (optional)">
            <p className="mb-3 text-[13px] text-muted">
              Set a goal to see the most you could offer. These start blank and
              are never filled in for you.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <TextInput
                label="Minimum return (%)"
                value={draft.minRoi}
                onChange={set("minRoi")}
                inputMode="decimal"
              />
              <MoneyInput
                label="Minimum profit"
                value={draft.minProfit}
                onChange={set("minProfit")}
              />
            </div>
            <OfferLimitView a={a} money={money} />
          </Section>
        </>
      ) : null}
    </>
  );
}

type Analysis = ReturnType<typeof analyzeDraft>;

function Summary({
  draft,
  a,
  money,
}: {
  draft: DealDraft;
  a: Analysis;
  money: (c: number) => string;
}) {
  const o = a.outcome;
  return (
    <section className="card mb-4 p-4" aria-label="Estimate">
      {o.status === "ok" && !a.currencyMismatch ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-sm text-muted">Estimated return</p>
              <p
                className={`num text-3xl font-semibold ${o.profit < 0 ? "text-negative" : ""}`}
              >
                {formatRoi(o.roiBps)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted">Profit</p>
              <p
                className={`num text-3xl font-semibold ${o.profit < 0 ? "text-negative" : ""}`}
              >
                {money(o.profit)}
              </p>
            </div>
          </div>
          <p className="mt-2 text-[13px] text-muted">
            {o.roiBps === null
              ? "Return isn't available when it costs you nothing. "
              : ""}
            Buying at {money(o.offer)}
            {cents(draft.asking) !== null && cents(draft.asking) !== o.offer
              ? ` (asking ${money(cents(draft.asking)!)})`
              : ""}
            , all-in {money(o.allInCost)}. Selling for {money(a.inputs.resale!)}{" "}
            less {money(o.sellingCosts)} costs leaves {money(o.netProceeds)}.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted">
          {a.currencyMismatch
            ? "Convert the price to your currency to see an estimate."
            : `To see an estimate, fill in: ${o.status === "missing" ? o.missing.map((m) => MISSING_LABELS[m]).join(", ") : ""}.`}
        </p>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-sm">
        <div>
          <dt className="text-muted">Selling time</dt>
          <dd>
            {a.sellingTime.status === "ok"
              ? `About ${a.sellingTime.medianDays} days`
              : NOT_ENOUGH_TIME_DATA}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Sale price based on</dt>
          <dd>
            {a.resale.label}
            {a.resale.evidenceCount ? ` (${a.resale.evidenceCount} sales)` : ""}
          </dd>
        </div>
      </dl>
      {a.resale.scenario ? (
        <p className="mt-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[13px]">
          Scenario: uses your own estimate, not recorded sales.
        </p>
      ) : null}
      {a.limit.status === "ok" ? (
        <p className="mt-2 text-sm">
          Highest offer for your goals:{" "}
          <span className="num font-semibold">{money(a.limit.maxOffer)}</span>
        </p>
      ) : null}
      <Link href="/ask" className="btn btn-primary mt-3 w-full">
        <MessageCircle size={16} aria-hidden />
        Ask about this deal
      </Link>
    </section>
  );
}

function OfferLimitView({
  a,
  money,
}: {
  a: Analysis;
  money: (c: number) => string;
}) {
  const l = a.limit;
  if (l.status === "no-goals") return null;
  let body: string;
  if (l.status === "ok") {
    const goal = l.limitedBy === "roi" ? "minimum return" : "minimum profit";
    body = `Offer up to ${money(l.maxOffer)} (all-in ${money(l.maxAllInCost)}). Your ${goal} sets this limit: one cent more and it's missed.`;
  } else if (l.status === "missing") {
    body = `To work out a limit, fill in: ${l.missing.map((m) => MISSING_LABELS[m]).join(", ")}.`;
  } else {
    body = l.reason;
  }
  return <p className="mt-3 rounded-xl bg-surface-2 p-3 text-sm">{body}</p>;
}

function MySalesResult({
  result,
  money,
}: {
  result: ExactSalesResult;
  money: (c: number) => string;
}) {
  if (result.status === "unavailable")
    return <p className="mt-2 text-sm text-muted">{result.message}</p>;
  return (
    <div className="mt-2 text-sm">
      <p>
        {result.sales.length
          ? `Found ${result.sales.length} of your sales with exactly this name.`
          : "None of your sales have exactly this name."}
      </p>
      {result.sales.length ? (
        <ul className="mt-1 divide-y divide-line rounded-xl border border-line">
          {result.sales.map((s) => (
            <li key={s.id} className="flex justify-between gap-2 px-3 py-2">
              <Link href={s.href} className="min-w-0 truncate">
                {s.soldOn} · {s.title}
              </Link>
              <span className="num shrink-0">{money(s.totalCents)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {result.excluded.length || result.nearMisses.length ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-muted">
            Not counted ({result.excluded.length + result.nearMisses.length})
          </summary>
          <ul className="mt-1 grid gap-1 text-[13px]">
            {result.excluded.map((e, i) => (
              <li key={`e${i}`}>
                <Link href={e.href}>{e.title}</Link>: {e.reason}
              </li>
            ))}
            {result.nearMisses.map((e, i) => (
              <li key={`n${i}`}>
                <Link href={e.href}>{e.title}</Link>: {e.reason}
                {e.words ? ` (“${e.words}”)` : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function ManualSales({
  draft,
  update,
  money,
  count,
}: {
  draft: DealDraft;
  update: (p: Partial<DealDraft>) => void;
  money: (c: number) => string;
  count: number;
}) {
  const [amount, setAmount] = useState("");
  const [soldOn, setSoldOn] = useState("");
  const [listedOn, setListedOn] = useState("");
  const c = cents(amount);
  const valid =
    c !== null &&
    c > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(soldOn) &&
    (!listedOn || listedOn <= soldOn);
  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2">
        <MoneyInput
          label="Sold total"
          value={amount}
          onChange={(e) => setAmount(e.currentTarget.value)}
          hint="Price + buyer postage"
        />
        <DateInput label="Date sold" value={soldOn} onChange={setSoldOn} />
        <DateInput
          label="Date listed (optional)"
          value={listedOn}
          onChange={setListedOn}
        />
        <button
          type="button"
          disabled={!valid}
          onClick={() => {
            update({
              manualSales: [
                ...draft.manualSales,
                { id: newId(), amount, soldOn, listedOn },
              ],
            });
            setAmount("");
            setSoldOn("");
            setListedOn("");
          }}
          className="btn btn-secondary self-end"
        >
          Add sale
        </button>
      </div>
      {draft.manualSales.length ? (
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line text-sm">
          {draft.manualSales.map((m) => (
            <li
              key={m.id}
              className="flex items-center justify-between gap-2 px-3 py-1.5"
            >
              <span>
                {m.soldOn}
                {m.listedOn ? (
                  <span className="text-muted"> · listed {m.listedOn}</span>
                ) : null}
              </span>
              <span className="flex items-center gap-2">
                <span className="num">
                  {cents(m.amount) !== null
                    ? money(cents(m.amount)!)
                    : m.amount}
                </span>
                <button
                  type="button"
                  aria-label="Remove this sale"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2"
                  onClick={() =>
                    update({
                      manualSales: draft.manualSales.filter(
                        (x) => x.id !== m.id,
                      ),
                    })
                  }
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-1 text-[13px] text-muted">
        {count} {count === 1 ? "sale" : "sales"} entered. Only sold prices
        count: not asking prices, offers or active listings.
      </p>
    </div>
  );
}

function FlagList({
  title,
  flags,
  checked,
  onToggle,
  empty,
}: {
  title: string;
  flags: DealDraft["flags"];
  checked: boolean;
  onToggle: (message: string) => void;
  empty?: string;
}) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      {flags.length ? (
        <ul className="grid gap-1.5">
          {flags.map((f) => (
            <li
              key={f.message}
              className="flex items-start gap-2 rounded-xl bg-surface-2 p-2.5 text-sm"
            >
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-[var(--accent)]"
                checked={checked}
                onChange={() => onToggle(f.message)}
                aria-label={
                  checked
                    ? `Mark “${f.message}” as not checked`
                    : `I've checked: ${f.message}`
                }
              />
              <span>
                {f.message}
                {f.words ? (
                  <span className="block text-[13px] text-muted">
                    Listing says: “{f.words}”
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{empty}</p>
      )}
    </div>
  );
}

function SourceOption({
  value,
  current,
  onPick,
  label,
  detail,
  disabled,
}: {
  value: ResaleSource;
  current: ResaleSource;
  onPick: (v: ResaleSource) => void;
  label: string;
  detail: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex items-start gap-2.5 rounded-xl border border-line p-3 ${disabled ? "opacity-60" : "cursor-pointer"}`}
    >
      <input
        type="radio"
        name="resale-source"
        className="mt-1 h-4 w-4"
        checked={current === value}
        disabled={disabled}
        onChange={() => onPick(value)}
      />
      <span className="text-sm">
        <span className="font-medium">{label}</span>
        <span className="block text-[13px] text-muted">{detail}</span>
      </span>
    </label>
  );
}

function Section({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card mb-4 p-4" aria-labelledby={`step-${n}`}>
      <h2 id={`step-${n}`} className="mb-3 font-semibold">
        <span className="text-muted">{n}.</span> {title}
      </h2>
      {children}
    </section>
  );
}

function TextInput({
  label,
  hint,
  error,
  ...input
}: {
  label: string;
  hint?: string;
  error?: string;
} & React.ComponentProps<"input">) {
  const id = `f-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input
        id={id}
        className="input"
        aria-invalid={error ? true : undefined}
        {...input}
      />
      {error ? (
        <p className="mt-1 text-sm text-negative">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[13px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function MoneyInput(
  props: {
    label: string;
    value: string;
    hint?: string;
  } & React.ComponentProps<"input">,
) {
  const c = cents(props.value);
  const bad = props.value.trim() !== "" && c === null;
  return (
    <TextInput
      inputMode="decimal"
      {...props}
      error={bad ? "Enter an amount like 12.50" : undefined}
      hint={props.hint ?? (props.value.trim() === "" ? "Unknown" : undefined)}
    />
  );
}

function DateInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = `d-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input
        id={id}
        type="date"
        className="input"
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    </div>
  );
}
