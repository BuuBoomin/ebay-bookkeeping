"use client";

import { ArrowUp, ExternalLink, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import type { Answer } from "@/lib/assistant/answers";
import { analyzeDraft, MISSING_LABELS } from "@/lib/assistant/deal-math";
import {
  clearDraft,
  useDealDraft,
  type DealDraft,
} from "@/lib/assistant/deal-store";
import { routeQuestion, SUGGESTED_QUESTIONS } from "@/lib/assistant/intents";
import { formatRoi } from "@/lib/calculator/deal";
import { formatMoney } from "@/lib/money";
import { askLedger } from "./actions";

type Turn = { id: number; question: string; answer: Answer | null };

const CAN_ANSWER =
  "I can answer these for now: what if they take a price, have I sold this before, how much did I make, which listings are old, how much is tied up in stock, and which items made the most.";

export function AskClient({
  currency,
  analyze,
}: {
  currency: string;
  analyze: boolean;
}) {
  const stored = useDealDraft();
  // With the analyzer turned off there's no deal to ask about.
  const draft = analyze ? stored : null;
  const questions = analyze
    ? SUGGESTED_QUESTIONS
    : SUGGESTED_QUESTIONS.slice(2);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const nextId = useRef(1);
  // Bumped whenever the item changes or the chat is cleared, so answers to
  // earlier questions that arrive late are dropped.
  const epoch = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const money = (c: number) => formatMoney(c, currency);

  function reset() {
    epoch.current++;
    setTurns([]);
  }

  function answerFor(question: string): Answer | Promise<Answer> {
    const intent = routeQuestion(question);
    if (!intent) return { label: "My business", text: CAN_ANSWER };
    if (
      !analyze &&
      (intent.op === "simulateOffer" || intent.op === "findMyExactSales")
    ) {
      return {
        label: "This deal",
        text: "Analyzing a listing is turned off for now, so there's no deal to ask about.",
      };
    }
    if (intent.op === "simulateOffer")
      return simulate(draft, intent.offerCents, money);
    if (intent.op === "findMyExactSales") {
      if (!draft?.name.trim()) {
        return {
          label: "My sales",
          text: "Which item? Start one in Analyze a listing, then ask again.",
        };
      }
      return askLedger({
        op: "findMyExactSales",
        name: draft.name,
        barcode: draft.barcode,
      });
    }
    return askLedger(intent);
  }

  async function send(question: string) {
    const q = question.trim();
    if (!q) return;
    const id = nextId.current++;
    const myEpoch = epoch.current;
    setText("");
    setTurns((t) => [...t, { id, question: q, answer: null }]);
    let answer: Answer;
    try {
      answer = await answerFor(q);
    } catch {
      answer = {
        label: "My business",
        text: "Couldn't get an answer just now. Check your connection and try again.",
      };
    }
    if (myEpoch !== epoch.current) return;
    setTurns((t) =>
      t.map((turn) => (turn.id === id ? { ...turn, answer } : turn)),
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {draft?.name ? (
        <div className="flex items-center gap-2">
          <span className="chip max-w-full gap-1.5 pr-1" aria-current="true">
            <span className="truncate">{draft.name}</span>
            <button
              type="button"
              aria-label={`Stop asking about ${draft.name}`}
              className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-surface-2"
              onClick={() => {
                clearDraft();
                reset();
              }}
            >
              <X size={14} aria-hidden />
            </button>
          </span>
          <Link href="/analyze" className="text-sm text-accent">
            Edit deal
          </Link>
        </div>
      ) : analyze ? (
        <p className="text-sm text-muted">
          Asking about your business.{" "}
          <Link href="/analyze" className="text-accent">
            Analyze a listing
          </Link>{" "}
          to ask about a deal.
        </p>
      ) : null}

      {turns.length ? (
        <ol className="flex flex-col gap-3" aria-live="polite">
          {turns.map((t) => (
            <li key={t.id} className="flex flex-col gap-2">
              <p className="self-end rounded-2xl rounded-br-md bg-accent px-3.5 py-2 text-[15px] text-accent-fg">
                {t.question}
              </p>
              {t.answer ? (
                <AnswerCard answer={t.answer} />
              ) : (
                <p className="text-sm text-muted">Looking that up…</p>
              )}
            </li>
          ))}
        </ol>
      ) : null}

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {questions.map((q) => (
          <button
            key={q}
            type="button"
            className="chip"
            onClick={() => {
              setText(q);
              inputRef.current?.focus();
            }}
          >
            {q}
          </button>
        ))}
      </div>

      <form
        className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 flex items-end gap-2 bg-bg/90 px-4 py-2 backdrop-blur md:bottom-0"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <label htmlFor="question" className="sr-only">
          Your question
        </label>
        <textarea
          id="question"
          ref={inputRef}
          rows={1}
          className="input min-h-11 flex-1 resize-none"
          placeholder="Ask about your sales, stock or this deal"
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(text);
            }
          }}
        />
        <button
          type="submit"
          className="btn btn-primary h-11 w-11 shrink-0 px-0"
          aria-label="Ask"
          disabled={!text.trim()}
        >
          <ArrowUp size={18} aria-hidden />
        </button>
      </form>
      {turns.length ? (
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 self-start text-sm text-muted"
        >
          <Trash2 size={14} aria-hidden /> Clear the conversation
        </button>
      ) : null}
      <p className="text-[13px] text-muted">
        Answers come only from your own records and the deal you entered.
        Nothing here changes your books, and the conversation is forgotten when
        you sign out or close the tab.
      </p>
    </div>
  );
}

function simulate(
  draft: DealDraft | null,
  offerCents: number,
  money: (c: number) => string,
): Answer {
  if (!draft?.id) {
    return {
      label: "This deal",
      text: "Which deal? Start one in Analyze a listing, then ask again.",
    };
  }
  const a = analyzeDraft(draft, offerCents);
  const o = a.outcome;
  if (a.currencyMismatch)
    return {
      label: "This deal",
      text: "Convert the listing's price to your currency first.",
    };
  if (o.status !== "ok") {
    return {
      label: "This deal",
      text: `I need a few more figures first: ${o.missing.map((m) => MISSING_LABELS[m]).join(", ")}.`,
      links: [{ href: "/analyze", label: "Fill them in" }],
    };
  }
  const base = analyzeDraft(draft).outcome;
  const diff = base.status === "ok" ? o.profit - base.profit : null;
  const met = a.limit.status === "ok" ? offerCents <= a.limit.maxOffer : null;
  return {
    label: "This deal",
    scenario: a.resale.scenario
      ? "Scenario: uses your own estimate of the sale price, not recorded sales."
      : undefined,
    text: `At ${money(offerCents)}, you'd make about ${money(o.profit)}, a ${formatRoi(o.roiBps)} return.${
      diff !== null && diff !== 0 && base.status === "ok"
        ? ` That's ${money(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than at ${money(base.offer)}.`
        : ""
    }${met === null ? "" : met ? " It meets your goals." : " It misses your goals."}`,
    calculation: [
      `Expected sale ${money(a.inputs.resale!)} (${a.resale.label}${a.resale.evidenceCount ? `, ${a.resale.evidenceCount} sales` : ""})`,
      `− selling costs ${money(o.sellingCosts)} = ${money(o.netProceeds)} left after selling`,
      `Offer ${money(offerCents)} + buying costs ${money(o.allInCost - offerCents)} = ${money(o.allInCost)} all-in`,
      `Profit ${money(o.netProceeds)} − ${money(o.allInCost)} = ${money(o.profit)}`,
      o.roiBps === null
        ? "Return isn't available when it costs nothing."
        : `Return ${money(o.profit)} ÷ ${money(o.allInCost)} = ${formatRoi(o.roiBps)}`,
      "Just a what-if: your offer and the asking price in the analyzer stay as they are.",
    ],
  };
}

function AnswerCard({ answer }: { answer: Answer }) {
  return (
    <div className="card p-3.5 text-[15px]">
      <p className="mb-1 flex flex-wrap items-center gap-x-2 text-[13px] text-muted">
        <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent-strong">
          {answer.label}
        </span>
        {answer.period ? <span>{answer.period}</span> : null}
      </p>
      {answer.scenario ? (
        <p className="mb-1 text-[13px] font-medium">{answer.scenario}</p>
      ) : null}
      <p>{answer.text}</p>
      {answer.records?.length ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-accent">
            View records ({answer.records.length})
          </summary>
          <Records records={answer.records} />
        </details>
      ) : null}
      {answer.setAside?.length ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-accent">
            {answer.label === "My sales" ? "Not counted" : "Best return"} (
            {answer.setAside.length})
          </summary>
          <Records records={answer.setAside} />
        </details>
      ) : null}
      {answer.calculation?.length ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-accent">
            Show calculation
          </summary>
          <ul className="mt-1 list-disc pl-5 text-sm text-muted">
            {answer.calculation.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {answer.links?.length ? (
        <p className="mt-2 flex flex-wrap gap-3 text-sm">
          {answer.links.map((l) => (
            <Link key={l.href} href={l.href} className="text-accent">
              {l.label}
            </Link>
          ))}
        </p>
      ) : null}
    </div>
  );
}

function Records({ records }: { records: NonNullable<Answer["records"]> }) {
  return (
    <ul className="mt-1 divide-y divide-line text-sm">
      {records.map((r, i) => {
        const external = r.href?.startsWith("http");
        const title = r.href ? (
          external ? (
            <a
              href={r.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1"
            >
              {r.title} <ExternalLink size={12} aria-hidden />
            </a>
          ) : (
            <Link href={r.href}>{r.title}</Link>
          )
        ) : (
          r.title
        );
        return (
          <li key={i} className="flex justify-between gap-2 py-1.5">
            <span className="min-w-0">
              <span className="block truncate">{title}</span>
              {r.meta ? (
                <span className="block text-[13px] text-muted">{r.meta}</span>
              ) : null}
            </span>
            {r.amount ? <span className="num shrink-0">{r.amount}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
